export const LIBRARY_ID = '7f000101-a02b-16c6-81a0-2b504de20001';
export const BOOK_ID = 'b0000000-0000-4000-8000-000000000001';
export const CHAPTER_ID = 'c0000000-0000-4000-8000-000000000001';
export const PLUGIN_TASK_ID = 'p0000000-0000-4000-8000-000000000001';
export const BOOK_FILE_TASK_ID = 'f0000000-0000-4000-8000-000000000001';

export const page = <T>(content: T[], size = 50, totalElements = content.length) => ({
    content,
    page: {size, number: 0, totalElements, totalPages: Math.max(1, Math.ceil(totalElements / size))}
});

export const libraryStatistics = (overrides: Record<string, unknown> = {}) => ({
    libraryId: LIBRARY_ID, booksCount: 12, chaptersCount: 120, postsCount: 3, collectionsCount: 1,
    tagsCount: 40, tagCategoriesCount: 4, artistsCount: 7, ...overrides
});

export const book = (overrides: Record<string, unknown> = {}) => ({
    id: BOOK_ID,
    title: 'Pony Quest',
    status: 'IN_PROGRESS',
    rating: 'TEEN',
    views: 1500,
    likes: 30,
    dislikes: 2,
    totalWordCount: 54000,
    chaptersCount: 2,
    shortDescriptionHtml: '<p>A short description.</p>',
    descriptionHtml: '<p>A much longer description.</p>',
    publishDate: '2026-01-10T10:00:00Z',
    createdAt: '2026-01-10T10:00:00Z',
    tags: [{id: 't1', name: 'adventure', category: {id: 'tc1', name: 'Genre', hexColor: '#3366ff'}}],
    artists: [{id: 'a1', nicknames: [{nickname: 'Alias', priority: 0}, {nickname: 'Snowy', priority: 10}]}],
    library: {id: LIBRARY_ID, likesEnabled: true, dislikesEnabled: false},
    prequels: [],
    sequels: [],
    ...overrides
});

export const chapter = (overrides: Record<string, unknown> = {}) => ({
    id: CHAPTER_ID,
    title: 'Chapter One',
    chapterNumber: 1,
    views: 100,
    currentNumberOfWords: 1200,
    versionsCount: 2,
    publishDate: '2026-01-11T10:00:00Z',
    createdAt: '2026-01-11T10:00:00Z',
    ...overrides
});

export const version = (overrides: Record<string, unknown> = {}) => ({
    id: 'v0000000-0000-4000-8000-000000000001',
    chapterVersion: 1,
    contentHtml: '<p>The quick brown fox jumps over the lazy dog.</p>',
    wordCount: 9,
    contentUpdatedAt: '2026-01-11T10:00:00Z',
    createdAt: '2026-01-11T10:00:00Z',
    ...overrides
});

export const pluginImportTask = (overrides: Record<string, unknown> = {}) => ({
    id: PLUGIN_TASK_ID,
    status: 'COMPLETED',
    provider: 'fimfarchive',
    fileName: 'index.json',
    createdAt: '2026-11-30T10:00:00Z',
    startAt: '2026-11-30T10:00:00Z',
    startedAt: '2026-11-30T10:00:05Z',
    finishedAt: '2026-11-30T10:10:00Z',
    errors: [],
    warnings: [],
    log: 'Import finished.',
    destinationLibraryReferenceId: LIBRARY_ID,
    downloadExternalMedia: false,
    ...overrides
});

export const bookFileTask = (overrides: Record<string, unknown> = {}) => ({
    id: BOOK_FILE_TASK_ID,
    status: 'COMPLETED',
    sourceBookReferenceId: BOOK_ID,
    createdAt: '2026-11-30T11:00:00Z',
    startAt: '2026-11-30T11:00:00Z',
    startedAt: '2026-11-30T11:00:02Z',
    finishedAt: '2026-11-30T11:01:00Z',
    errors: [],
    warnings: [],
    log: 'Generated epub.',
    ...overrides
});

/** Decodes the base64url `Furrify-Spec` header back into the readable spec string. */
export const decodeSpec = (header: string | string[] | undefined): string => {
    const value = Array.isArray(header) ? header[0] : header;
    if (!value) return '';
    const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
    return decodeURIComponent(escape(atob(base64 + '='.repeat((4 - base64.length % 4) % 4))));
};
