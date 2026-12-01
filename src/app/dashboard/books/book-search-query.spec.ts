import {buildSpecString, SpecConnector, SpecOperator} from '../../../store/common/specification';
import {formatSearchTerm, parseBookSearchQuery} from './book-search-query';

const spec = (query: string) => buildSpecString({connector: SpecConnector.AND, conditions: parseBookSearchQuery(query)}) ?? '';

describe('parseBookSearchQuery', () => {
    it('ignores empty / whitespace-only input', () => {
        expect(parseBookSearchQuery('')).toEqual([]);
        expect(parseBookSearchQuery('   ,  , ')).toEqual([]);
        expect(parseBookSearchQuery(null)).toEqual([]);
    });

    it('splits plain words into AND-ed text terms and collapses whitespace', () => {
        const conditions = parseBookSearchQuery('  dragon   quest ');
        expect(conditions.length).toBe(2);
        expect(spec('dragon   quest')).toContain('(title like^ %dragon%)');
        expect(spec('dragon   quest')).toContain('(title like^ %quest%)');
    });

    it('keeps quoted phrases together, including commas', () => {
        expect(parseBookSearchQuery('"hello,  world"').length).toBe(1);
        expect(spec('"hello,  world"')).toContain('%hello, world%');
    });

    it('parses tags with spaces (legacy comma style) and multiple tags', () => {
        expect(spec('#slice of life, @Author')).toContain('(tags.name =^ slice of life)');
        const two = parseBookSearchQuery('#romance #adventure');
        expect(two.length).toBe(2);
        expect(spec('#"slice of life" dragons')).toContain('(title like^ %dragons%)');
    });

    it('parses artists', () => {
        expect(spec('@ Some  Author')).toContain('(artists.nicknames.nickname =^ Some Author)');
        expect(spec('by:someone')).toContain('(artists.nicknames.nickname =^ someone)');
    });

    it('parses numeric filters with spaces, suffixes and ranges', () => {
        expect(spec('words: > 1000')).toBe('(totalWordCount > 1000)');
        expect(spec('words:>=5k <20k')).toBe('((totalWordCount >= 5000) && (totalWordCount < 20000))');
        expect(spec('WC:1k-50k')).toBe('((totalWordCount >= 1000) && (totalWordCount <= 50000))');
        expect(spec('views:>1.5k')).toBe('(views > 1500)');
        expect(spec('likes:10')).toBe('(likes = 10)');
    });

    it('does not swallow plain numbers after a complete numeric filter', () => {
        const s = spec('words:>1000 1984');
        expect(s).toContain('(totalWordCount > 1000)');
        expect(s).toContain('%1984%');
    });

    it('treats unknown key: prefixes as text instead of dropping them', () => {
        expect(spec('Fallout: Equestria')).toContain('%Fallout:%');
        expect(spec('Fallout: Equestria')).toContain('%Equestria%');
    });

    it('parses ratings including alternatives', () => {
        expect(spec('rating:teen')).toBe('(rating = TEEN)');
        expect(spec('rating:teen|mature')).toBe('((rating = TEEN) || (rating = MATURE))');
    });

    it('replaces spec grammar characters with wildcards', () => {
        const s = spec('foo(bar) a&&b');
        expect(s).toContain('%foo_bar_%');
        expect(s).toContain('%a__b%');
        expect(spec('#rock&roll')).toContain('(tags.name like^ rock_roll)');
    });

    it('de-duplicates repeated terms', () => {
        expect(parseBookSearchQuery('dragon Dragon, #a #A').length).toBe(2);
    });

    it('mixes everything', () => {
        const conditions = parseBookSearchQuery('#romance, @author words:>10k rating:teen dragons');
        expect(conditions.length).toBe(5);
    });
});

describe('formatSearchTerm', () => {
    it('quotes values with separators', () => {
        expect(formatSearchTerm('@', 'Simple')).toBe('@Simple');
        expect(formatSearchTerm('@', 'Two Words')).toBe('@"Two Words"');
        expect(spec(formatSearchTerm('@', 'Two Words'))).toBe('(artists.nicknames.nickname =^ Two Words)');
    });
});
