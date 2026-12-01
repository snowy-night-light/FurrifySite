import {EntitySpecification, SpecConnector, SpecOperator} from '../../../store/common/specification';

/**
 * Book search bar syntax.
 *
 *   pony quest              -> every word must appear in title / short description / description
 *   "pony quest"            -> exact phrase
 *   #romance  #"slice of life" -> tag (name or alias), case-insensitive
 *   @SomeAuthor               -> artist nickname, case-insensitive
 *   words:>10000  words:1k-50k  words:>=5k <20k   (also wordcount:, wc:)
 *   views:>1000  likes:>=50  dislikes:<10
 *   rating:everyone  rating:teen|mature
 *   tag:romance  artist:name  title:"some title"
 *
 * Commas and whitespace both separate terms. A #tag / @artist value keeps consuming following words
 * until a comma or the next filter (so "#slice of life, @author" still works); use quotes or commas
 * when you want plain text right after a tag. Unknown "key:" prefixes are treated as plain text,
 * so titles like "Fallout: Equestria" are searchable.
 */

interface Word {
    text: string;
    /** Word began with a quote, so it can never be a filter (e.g. "#notatag"). */
    literal: boolean;
    /** Word contained a quoted section. */
    quoted: boolean;
}

type FilterKind = 'tag' | 'artist' | 'title' | 'numeric' | 'rating';

interface FilterDef {
    kind: FilterKind;
    field?: string;
}

const KEYED_FILTERS: Record<string, FilterDef> = {
    words: {kind: 'numeric', field: 'totalWordCount'},
    wordcount: {kind: 'numeric', field: 'totalWordCount'},
    wc: {kind: 'numeric', field: 'totalWordCount'},
    views: {kind: 'numeric', field: 'views'},
    likes: {kind: 'numeric', field: 'likes'},
    dislikes: {kind: 'numeric', field: 'dislikes'},
    rating: {kind: 'rating'},
    tag: {kind: 'tag'},
    artist: {kind: 'artist'},
    author: {kind: 'artist'},
    by: {kind: 'artist'},
    title: {kind: 'title'},
};

const TEXT_FIELDS = ['title', 'shortDescriptionHtml', 'descriptionHtml'];
const MAX_TEXT_TERMS = 16;

/**
 * Characters that can break the Furrify-Spec grammar (grouping, connectors, quoting).
 * In LIKE values they are replaced by the single-char wildcard "_", which still matches the original character.
 */
const UNSAFE_SPEC_CHARS = /[()&|"'\\]/g;
/** Non-global twin of {@link UNSAFE_SPEC_CHARS} for `.test()`, which would otherwise keep state in `lastIndex`. */
const HAS_UNSAFE_SPEC_CHAR = /[()&|"'\\]/;

const WHITESPACE_RUN = /\s+/g;
const WHITESPACE_CHAR = /\s/;

/** "key:value" filter word, e.g. "words:>1000" or "title:pony". */
const KEYED_FILTER_WORD = /^([a-z]+):(.*)$/is;

/** A word that can continue a numeric filter: an operator, a number, a range, or a combination ("> 1k", "1k-5k", ".."). */
const NUMERIC_WORD = /^(>=|<=|=>|=<|≥|≤|>|<|=|-|\.\.)?(\d[\d_.]*[km]?)?((-|\.\.)(\d[\d_.]*[km]?)?)?$/i;
/** Numeric continuation word that begins with an operator or range separator ("> 1000", "-5k"). */
const STARTS_WITH_NUMERIC_OPERATOR = /^(>|<|=|≥|≤|-|\.\.)/;
/** Numeric filter part that ends with a dangling operator or range separator ("words:>", "1k-"). */
const ENDS_WITH_NUMERIC_OPERATOR = /(>|<|=|≥|≤|-|\.\.)$/;

/** Number with an optional k/m suffix, e.g. "1.5k" (underscores stripped beforehand). */
const NUMBER_WITH_SUFFIX = /^(\d+(?:\.\d+)?)([km]?)$/i;
const NUMBER_SEPARATOR = /_/g;
/** Range like "1k-50k", "1000..", "..5k". */
const NUMERIC_RANGE = /^(\d[\d_.]*[km]?)?(?:-|\.\.)(\d[\d_.]*[km]?)?$/i;
/** One comparison like ">=5k" or "20000"; global so all comparisons in ">=5k<20k" are found. */
const NUMERIC_COMPARISON = /(>=|<=|=>|=<|≥|≤|>|<|=)?(\d[\d_.]*[km]?)/gi;

/** Separators between ratings in "rating:teen|mature" (or "teen/mature"). */
const RATING_SEPARATOR = /[|/]/;
const NON_RATING_CHARS = /[^A-Z0-9_]/g;

/** Characters that force a formatted search term to be quoted. */
const NEEDS_QUOTING = /[\s,"]/;
const DOUBLE_QUOTE = /"/g;

const collapseWhitespace = (value: string) => value.replace(WHITESPACE_RUN, ' ').trim();

/** Splits a query into comma-separated chunks of whitespace-separated words, honouring quotes. */
const tokenize = (query: string): Word[][] => {
    const chunks: Word[][] = [];
    let words: Word[] = [];
    let text = '';
    let literal = false;
    let quoted = false;
    let inQuotes = false;
    let started = false;

    const endWord = () => {
        if (started && (text.length > 0 || quoted)) {
            words.push({text, literal, quoted});
        }
        text = '';
        literal = false;
        quoted = false;
        started = false;
    };
    const endChunk = () => {
        endWord();
        if (words.length > 0) {
            chunks.push(words);
        }
        words = [];
    };

    for (let i = 0; i < query.length; i++) {
        const ch = query[i];

        if (inQuotes) {
            if (ch === '\\' && query[i + 1] === '"') {
                text += '"';
                i++;
            } else if (ch === '"') {
                inQuotes = false;
            } else {
                text += ch;
            }
            continue;
        }

        if (ch === '"') {
            if (!started) {
                literal = true;
            }
            started = true;
            quoted = true;
            inQuotes = true;
        } else if (ch === ',') {
            endChunk();
        } else if (WHITESPACE_CHAR.test(ch)) {
            endWord();
        } else {
            started = true;
            text += ch;
        }
    }
    // An unclosed quote simply runs to the end of the query (handy while still typing).
    endChunk();

    return chunks;
};

/** A word that starts a filter; `text` is what follows the prefix (e.g. "romance" for "#romance"). */
interface Starter extends Word {
    def: FilterDef;
}

const getStarter = (word: Word): Starter | null => {
    if (word.literal) {
        return null;
    }
    if (word.text.startsWith('#')) {
        return {...word, def: {kind: 'tag'}, text: word.text.substring(1)};
    }
    if (word.text.startsWith('@')) {
        return {...word, def: {kind: 'artist'}, text: word.text.substring(1)};
    }
    const match = word.text.match(KEYED_FILTER_WORD);
    if (match) {
        const def = KEYED_FILTERS[match[1].toLowerCase()];
        if (def) {
            return {...word, def, text: match[2]};
        }
    }
    return null;
};

const isNumericContinuation = (word: Word) => !word.literal && word.text.length > 0 && NUMERIC_WORD.test(word.text);

const parseNumber = (raw: string): number | null => {
    const match = raw.replace(NUMBER_SEPARATOR, '').match(NUMBER_WITH_SUFFIX);
    if (!match) {
        return null;
    }
    const multiplier = {'': 1, k: 1_000, m: 1_000_000}[match[2].toLowerCase()] ?? 1;
    const value = Math.round(parseFloat(match[1]) * multiplier);
    return Number.isFinite(value) ? value : null;
};

const OPERATORS: Record<string, SpecOperator> = {
    '>': SpecOperator.GREATER,
    '>=': SpecOperator.GREATER_EQUALS,
    '=>': SpecOperator.GREATER_EQUALS,
    '≥': SpecOperator.GREATER_EQUALS,
    '<': SpecOperator.LESSER,
    '<=': SpecOperator.LESSER_EQUALS,
    '=<': SpecOperator.LESSER_EQUALS,
    '≤': SpecOperator.LESSER_EQUALS,
    '=': SpecOperator.EQUALS,
    '': SpecOperator.EQUALS,
};

const buildNumericConditions = (field: string, value: string): EntitySpecification[] => {
    const compact = value.replace(WHITESPACE_RUN, '');
    const conditions: EntitySpecification[] = [];

    const range = compact.match(NUMERIC_RANGE);
    if (range && (range[1] || range[2])) {
        const min = range[1] ? parseNumber(range[1]) : null;
        const max = range[2] ? parseNumber(range[2]) : null;
        if (min !== null) conditions.push({field, operator: SpecOperator.GREATER_EQUALS, value: min});
        if (max !== null) conditions.push({field, operator: SpecOperator.LESSER_EQUALS, value: max});
        return conditions;
    }

    for (const match of compact.matchAll(NUMERIC_COMPARISON)) {
        const number = parseNumber(match[2]);
        if (number !== null) {
            conditions.push({field, operator: OPERATORS[match[1] ?? ''], value: number});
        }
    }
    return conditions;
};

/** Value for LIKE comparisons: wildcard-safe replacement of grammar characters. */
const likeSafe = (value: string) => collapseWhitespace(value).replace(UNSAFE_SPEC_CHARS, '_');

/** Exact (ignore case) match, falling back to a LIKE pattern when the value contains grammar characters. */
const exactMatch = (field: string, value: string): EntitySpecification => {
    const clean = collapseWhitespace(value);
    if (HAS_UNSAFE_SPEC_CHAR.test(clean)) {
        return {field, operator: SpecOperator.LIKE_IGNORE_CASE, value: likeSafe(clean)};
    }
    return {field, operator: SpecOperator.EQUALS_IGNORE_CASE, value: clean};
};

const textCondition = (term: string, fields: string[] = TEXT_FIELDS): EntitySpecification => {
    const pattern = `%${likeSafe(term)}%`;
    if (fields.length === 1) {
        return {field: fields[0], operator: SpecOperator.LIKE_IGNORE_CASE, value: pattern};
    }
    return {
        connector: SpecConnector.OR,
        conditions: fields.map(field => ({field, operator: SpecOperator.LIKE_IGNORE_CASE, value: pattern}))
    };
};

const tagCondition = (tag: string): EntitySpecification => ({
    connector: SpecConnector.OR,
    conditions: [exactMatch('tags.name', tag), exactMatch('tags.aliases.alias', tag)]
});

const ratingCondition = (value: string): EntitySpecification | null => {
    const ratings = [...new Set(value.split(RATING_SEPARATOR).map(r => r.trim().toUpperCase().replace(NON_RATING_CHARS, '')).filter(r => r))];
    if (ratings.length === 0) {
        return null;
    }
    const conditions = ratings.map(rating => ({field: 'rating', operator: SpecOperator.EQUALS, value: rating}));
    return conditions.length === 1 ? conditions[0] : {connector: SpecConnector.OR, conditions};
};

/**
 * Parses a book search query into spec conditions that should be AND-ed together.
 * Never throws; anything it can't understand becomes plain text search or is dropped if empty.
 */
export const parseBookSearchQuery = (query: string | null | undefined): EntitySpecification[] => {
    const conditions: EntitySpecification[] = [];
    const seen = new Set<string>();
    let textTerms = 0;

    const push = (key: string, condition: EntitySpecification | null) => {
        if (condition && !seen.has(key)) {
            seen.add(key);
            conditions.push(condition);
        }
    };
    const pushText = (term: string) => {
        const clean = collapseWhitespace(term);
        if (clean && textTerms < MAX_TEXT_TERMS && !seen.has('text:' + clean.toLowerCase())) {
            textTerms++;
            push('text:' + clean.toLowerCase(), textCondition(clean));
        }
    };

    for (const words of tokenize(query ?? '')) {
        let i = 0;
        while (i < words.length) {
            const word = words[i];
            const starter = getStarter(word);
            i++;

            if (!starter) {
                pushText(word.text);
                continue;
            }

            const {def} = starter;

            if (def.kind === 'numeric') {
                const parts = [starter.text];
                while (i < words.length && !getStarter(words[i]) && isNumericContinuation(words[i])) {
                    // A bare number ("1984") only continues the filter when the previous part was empty or a
                    // dangling operator ("words: > 1000"); otherwise it's plain text ("words:>1000 1984").
                    const previous = parts[parts.length - 1];
                    const startsWithOperator = STARTS_WITH_NUMERIC_OPERATOR.test(words[i].text);
                    const previousDangling = previous === '' || ENDS_WITH_NUMERIC_OPERATOR.test(previous);
                    if (!startsWithOperator && !previousDangling) {
                        break;
                    }
                    parts.push(words[i++].text);
                }
                buildNumericConditions(def.field!, parts.join(' '))
                    .forEach(c => push(`num:${JSON.stringify(c)}`, c));
                continue;
            }

            if (def.kind === 'rating') {
                push(`rating:${starter.text.toLowerCase()}`, ratingCondition(starter.text));
                continue;
            }

            // tag / artist / title: consume following words until a comma or the next filter,
            // unless the value itself was quoted (then it's complete).
            const parts = [starter.text];
            if (!starter.quoted) {
                while (i < words.length && !getStarter(words[i]) && !words[i].literal) {
                    parts.push(words[i++].text);
                }
            }
            const value = collapseWhitespace(parts.join(' '));
            if (!value) {
                continue;
            }

            if (def.kind === 'tag') {
                push(`tag:${value.toLowerCase()}`, tagCondition(value));
            } else if (def.kind === 'artist') {
                push(`artist:${value.toLowerCase()}`, exactMatch('artists.nicknames.nickname', value));
            } else {
                push(`title:${value.toLowerCase()}`, textCondition(value, ['title']));
            }
        }
    }

    return conditions;
};

/** Formats a prefixed search term (e.g. "@" + nickname), quoting it when it contains separators. */
export const formatSearchTerm = (prefix: '#' | '@', value: string): string => {
    const clean = collapseWhitespace(value);
    return NEEDS_QUOTING.test(clean) ? `${prefix}"${clean.replace(DOUBLE_QUOTE, '\\"')}"` : `${prefix}${clean}`;
};
