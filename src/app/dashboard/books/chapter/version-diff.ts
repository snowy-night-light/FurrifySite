/**
 * Word-level diff of two chapter versions' HTML, for side-by-side highlighting.
 *
 * Only text is compared; markup (formatting, images, styles) is kept as-is. Removed words are wrapped in
 * <del class="version-diff-del"> in the old HTML, added words in <ins class="version-diff-ins"> in the new HTML.
 *
 * Steps:
 *  1. Parse both HTML strings and split their text into tokens (words and punctuation), remembering for each token
 *     which DOM text node it came from and where in that node it sits.
 *  2. Skip the tokens both versions share at the start and the end; revisions usually change only a small part.
 *  3. Run Myers' O(ND) diff on the remaining middle to find the smallest set of removed / added tokens. When the
 *     middle differs too much (edit distance over MAX_EDIT_DISTANCE), mark the whole middle instead, so large
 *     rewrites can't freeze the page.
 *  4. Wrap the changed tokens in <del> / <ins> inside their original text nodes and serialize the HTML again.
 */

export interface VersionDiff {
    oldHtml: string;
    newHtml: string;
    addedWords: number;
    removedWords: number;
    /** True when the texts differ too much for word-by-word highlighting (the whole middle is marked). */
    coarse: boolean;
}

/** One word or punctuation mark, plus where it lives in the parsed DOM so it can be wrapped later. */
interface Token {
    text: string;
    textNode: Text;
    /** Character offsets of the token inside `textNode.data` (end is exclusive). */
    startOffset: number;
    endOffset: number;
}

/** Per-token flags: `removed[i]` for the old version's tokens, `added[j]` for the new version's. */
interface TokenChanges {
    removed: boolean[];
    added: boolean[];
}

export const DIFF_DEL_CLASS = 'version-diff-del';
export const DIFF_INS_CLASS = 'version-diff-ins';

/** Words (letters, digits, combining marks, apostrophes) or a single punctuation mark; whitespace is never a token. */
const TOKEN_PATTERN = /[\p{L}\p{N}\p{M}'’]+|[^\s\p{L}\p{N}\p{M}]/gu;
/** Text between two tokens that consists of whitespace only (so both can share one <del>/<ins>). */
const WHITESPACE_ONLY = /^\s*$/;
/** Elements whose text isn't visible content, so it is never compared. */
const NON_CONTENT_ELEMENTS = new Set(['SCRIPT', 'STYLE', 'TEMPLATE']);
/**
 * Most removals + additions Myers' algorithm may look for before giving up. Its cost grows with this number times
 * the text length, so the limit keeps comparing two completely different chapters fast.
 */
const MAX_EDIT_DISTANCE = 2000;

const parseHtml = (html: string): HTMLElement =>
    new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body;

/** Collects every token of the visible text under `root`, in document order. */
const tokenize = (root: HTMLElement): Token[] => {
    const tokens: Token[] = [];
    const textNodeWalker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: node => node.parentElement && NON_CONTENT_ELEMENTS.has(node.parentElement.tagName)
            ? NodeFilter.FILTER_REJECT
            : NodeFilter.FILTER_ACCEPT
    });

    for (let textNode = textNodeWalker.nextNode() as Text | null; textNode; textNode = textNodeWalker.nextNode() as Text | null) {
        for (const match of textNode.data.matchAll(TOKEN_PATTERN)) {
            tokens.push({
                text: match[0],
                textNode,
                startOffset: match.index!,
                endOffset: match.index! + match[0].length
            });
        }
    }
    return tokens;
};

/**
 * Myers' diff: finds the shortest edit script (fewest removals + additions) turning `oldWords` into `newWords`.
 *
 * Picture a grid with the old words along x and the new words along y. Moving right removes an old word, moving
 * down adds a new word, and moving diagonally keeps a word both versions share (free). Diagonal k is the line
 * x - y = k. For each number of edits `editCount` = 0, 1, 2... the algorithm records, per diagonal, the furthest x
 * it can reach with that many edits ("furthestX"), then follows free diagonal moves as far as possible ("snake").
 * The first `editCount` that reaches the bottom-right corner is the minimum; `backtrack` then walks the recorded
 * states backwards to see which words were removed or added.
 *
 * Returns null when more than `maxEditDistance` edits would be needed.
 */
const myersDiff = (oldWords: string[], newWords: string[], maxEditDistance: number): TokenChanges | null => {
    const oldCount = oldWords.length;
    const newCount = newWords.length;
    const maxPossibleEdits = oldCount + newCount;
    // Diagonals range from -maxPossibleEdits to +maxPossibleEdits; shift them so they can index a typed array.
    const diagonalOffset = maxPossibleEdits + 1;

    let furthestX = new Int32Array(2 * maxPossibleEdits + 3);
    /** furthestXHistory[editCount] = the furthestX values (diagonals -editCount-1..editCount+1) before that step. */
    const furthestXHistory: Int32Array[] = [];

    for (let editCount = 0; editCount <= Math.min(maxPossibleEdits, maxEditDistance); editCount++) {
        furthestXHistory.push(furthestX.slice(diagonalOffset - editCount - 1, diagonalOffset + editCount + 2));
        const nextFurthestX = furthestX.slice();

        // With `editCount` edits only every second diagonal between -editCount and editCount is reachable.
        for (let diagonal = -editCount; diagonal <= editCount; diagonal += 2) {
            // Arrive either from the diagonal above with a move down (an added word, x unchanged) or from the
            // diagonal below with a move right (a removed word, x + 1); pick whichever got further.
            const comesFromAbove = diagonal === -editCount
                || (diagonal !== editCount && furthestX[diagonalOffset + diagonal - 1] < furthestX[diagonalOffset + diagonal + 1]);
            let x = comesFromAbove
                ? furthestX[diagonalOffset + diagonal + 1]
                : furthestX[diagonalOffset + diagonal - 1] + 1;
            let y = x - diagonal;

            // Snake: shared words cost nothing, so follow them as far as they go.
            while (x < oldCount && y < newCount && oldWords[x] === newWords[y]) {
                x++;
                y++;
            }
            nextFurthestX[diagonalOffset + diagonal] = x;

            if (x >= oldCount && y >= newCount) {
                return backtrack(furthestXHistory, editCount, oldCount, newCount);
            }
        }
        furthestX = nextFurthestX;
    }
    return null;
};

/** Walks the recorded Myers states from the end back to the start, flagging every removed and added word. */
const backtrack = (furthestXHistory: Int32Array[], totalEdits: number, oldCount: number, newCount: number): TokenChanges => {
    const removed = new Array<boolean>(oldCount).fill(false);
    const added = new Array<boolean>(newCount).fill(false);
    let x = oldCount;
    let y = newCount;

    for (let editCount = totalEdits; editCount > 0; editCount--) {
        // The state before this edit, stored for diagonals -editCount-1..editCount+1 (shifted by editCount + 1).
        const previousState = furthestXHistory[editCount];
        const furthestXOn = (diagonal: number) => previousState[diagonal + editCount + 1];

        // Same choice as in myersDiff: was this edit a move down (added word) or a move right (removed word)?
        const diagonal = x - y;
        const cameFromAbove = diagonal === -editCount
            || (diagonal !== editCount && furthestXOn(diagonal - 1) < furthestXOn(diagonal + 1));
        const previousDiagonal = cameFromAbove ? diagonal + 1 : diagonal - 1;
        const previousX = furthestXOn(previousDiagonal);
        const previousY = previousX - previousDiagonal;

        // Undo the snake (shared words) that followed the edit, then undo the edit itself.
        while (x > previousX && y > previousY) {
            x--;
            y--;
        }
        if (cameFromAbove) {
            added[--y] = true;
        } else {
            removed[--x] = true;
        }
    }
    return {removed, added};
};

const countFlagged = (flags: boolean[]): number => flags.reduce((count, flagged) => count + (flagged ? 1 : 0), 0);

/**
 * Wraps every flagged token in a `tagName` element with `className`, inside its original text node. Neighbouring
 * flagged tokens in the same text node that are separated only by whitespace share one wrapper, so a changed
 * sentence is one highlight instead of one per word.
 */
const wrapFlaggedTokens = (tokens: Token[], flags: boolean[], tagName: 'del' | 'ins', className: string) => {
    // Group the flagged tokens by text node, keeping document order.
    const flaggedTokensByNode = new Map<Text, Token[]>();
    tokens.forEach((token, index) => {
        if (!flags[index]) return;
        const nodeTokens = flaggedTokensByNode.get(token.textNode) ?? [];
        nodeTokens.push(token);
        flaggedTokensByNode.set(token.textNode, nodeTokens);
    });

    for (const [textNode, flaggedTokens] of flaggedTokensByNode) {
        // Merge tokens into runs: a token joins the previous run when only whitespace lies between them.
        const runs: { startOffset: number, endOffset: number }[] = [];
        for (const token of flaggedTokens) {
            const previousRun = runs[runs.length - 1];
            if (previousRun && WHITESPACE_ONLY.test(textNode.data.slice(previousRun.endOffset, token.startOffset))) {
                previousRun.endOffset = token.endOffset;
            } else {
                runs.push({startOffset: token.startOffset, endOffset: token.endOffset});
            }
        }

        // Rebuild the text node as: unchanged text, <wrapper>changed text</wrapper>, unchanged text, ...
        const document = textNode.ownerDocument;
        const replacement = document.createDocumentFragment();
        let copiedUpTo = 0;
        for (const run of runs) {
            if (run.startOffset > copiedUpTo) {
                replacement.appendChild(document.createTextNode(textNode.data.slice(copiedUpTo, run.startOffset)));
            }
            const wrapper = document.createElement(tagName);
            wrapper.className = className;
            wrapper.textContent = textNode.data.slice(run.startOffset, run.endOffset);
            replacement.appendChild(wrapper);
            copiedUpTo = run.endOffset;
        }
        if (copiedUpTo < textNode.data.length) {
            replacement.appendChild(document.createTextNode(textNode.data.slice(copiedUpTo)));
        }
        textNode.replaceWith(replacement);
    }
};

export const diffVersionHtml = (oldHtml: string, newHtml: string): VersionDiff => {
    const oldRoot = parseHtml(oldHtml ?? '');
    const newRoot = parseHtml(newHtml ?? '');
    const oldTokens = tokenize(oldRoot);
    const newTokens = tokenize(newRoot);
    const oldWords = oldTokens.map(token => token.text);
    const newWords = newTokens.map(token => token.text);

    // Shared start and end are unchanged by definition; only the part in between needs diffing.
    let sharedPrefixLength = 0;
    while (sharedPrefixLength < oldWords.length && sharedPrefixLength < newWords.length
        && oldWords[sharedPrefixLength] === newWords[sharedPrefixLength]) {
        sharedPrefixLength++;
    }
    let sharedSuffixLength = 0;
    while (sharedSuffixLength < oldWords.length - sharedPrefixLength
        && sharedSuffixLength < newWords.length - sharedPrefixLength
        && oldWords[oldWords.length - 1 - sharedSuffixLength] === newWords[newWords.length - 1 - sharedSuffixLength]) {
        sharedSuffixLength++;
    }

    const oldMiddle = oldWords.slice(sharedPrefixLength, oldWords.length - sharedSuffixLength);
    const newMiddle = newWords.slice(sharedPrefixLength, newWords.length - sharedSuffixLength);
    const middleChanges = myersDiff(oldMiddle, newMiddle, MAX_EDIT_DISTANCE);
    // Too different for a word-by-word diff: treat the whole middle of both versions as changed.
    const coarse = middleChanges === null;

    // Map the middle's flags back onto the full token lists (prefix and suffix stay unflagged).
    const removed = new Array<boolean>(oldWords.length).fill(false);
    const added = new Array<boolean>(newWords.length).fill(false);
    (middleChanges?.removed ?? oldMiddle.map(() => true))
        .forEach((isRemoved, index) => removed[sharedPrefixLength + index] = isRemoved);
    (middleChanges?.added ?? newMiddle.map(() => true))
        .forEach((isAdded, index) => added[sharedPrefixLength + index] = isAdded);

    wrapFlaggedTokens(oldTokens, removed, 'del', DIFF_DEL_CLASS);
    wrapFlaggedTokens(newTokens, added, 'ins', DIFF_INS_CLASS);

    return {
        oldHtml: oldRoot.innerHTML,
        newHtml: newRoot.innerHTML,
        addedWords: countFlagged(added),
        removedWords: countFlagged(removed),
        coarse
    };
};
