/** Date values as they come from the API: generated DTOs type them as `Date`, but JSON delivers ISO strings. */
export type DateInput = Date | string | null | undefined;

/** Milliseconds since epoch, or `null` when the value is missing or not a valid date. */
export const parseTimestamp = (value: DateInput): number | null => {
    if (!value) return null;
    const timestamp = new Date(value).getTime();
    return Number.isNaN(timestamp) ? null : timestamp;
};

/** Milliseconds since epoch, or `fallback` (0 by default) when the value is missing or invalid; handy for sorting. */
export const toTimestamp = (value: DateInput, fallback = 0): number => parseTimestamp(value) ?? fallback;
