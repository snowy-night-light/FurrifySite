export const toDateTimeLocal = (value: Date | string | null | undefined): string => {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export const fromDateTimeLocal = (value: string | null | undefined): Date | undefined => {
    if (!value) return undefined;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? undefined : date;
};

export const parseWholeNumber = (value: string | number | null | undefined): number | null => {
    if (value === null || value === undefined) return null;
    const text = String(value).trim();
    if (text === '') return null;
    const parsed = Number(text);
    return Number.isInteger(parsed) ? parsed : null;
};

export const numberToInput = (value: number | null | undefined): string =>
    value === null || value === undefined ? '' : String(value);

export const WHOLE_NUMBER_PATTERN = /^\s*\d*\s*$/;
