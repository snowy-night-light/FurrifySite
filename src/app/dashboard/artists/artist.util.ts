import {ArtistDTO, ArtistNickname} from '../../../openapi/generated/storage';

/** Nicknames ordered by priority, highest (the primary one) first. */
export function sortNicknamesByPriority(nicknames: ArtistNickname[] | null | undefined): ArtistNickname[] {
    return [...(nicknames ?? [])].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
}

/** The artist's highest-priority nickname, or undefined when it has none; callers pick their own fallback. */
export function primaryNickname(artist: ArtistDTO | null | undefined): string | undefined {
    return sortNicknamesByPriority(artist?.nicknames)[0]?.nickname;
}
