import {parseTimestamp, toTimestamp} from './date.util';

describe('date util', () => {
    const iso = '2026-12-01T08:00:00.000Z';
    const ms = Date.parse(iso);

    it('parses dates and ISO strings', () => {
        expect(parseTimestamp(new Date(ms))).toBe(ms);
        expect(parseTimestamp(iso)).toBe(ms);
        expect(toTimestamp(iso)).toBe(ms);
    });

    it('treats missing and invalid values as null / fallback', () => {
        for (const value of [undefined, null, '', 'not a date', new Date(NaN)]) {
            expect(parseTimestamp(value)).toBeNull();
            expect(toTimestamp(value)).toBe(0);
            expect(toTimestamp(value, -1)).toBe(-1);
        }
    });
});
