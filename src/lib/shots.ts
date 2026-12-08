// Small text helpers shared by the Shots page and its tests.

// A table, not Date, so no time zone can shift a month.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** '2026-03' gives 'March 2026'. */
export function formatMonth(month: string): string {
  const [year, number] = month.split('-');
  return `${MONTHS[Number(number) - 1]} ${year}`;
}

/**
 * When a trip happened: its month, or with `since` the months it spans.
 * ('2024-07', '2024-06') gives 'June - July 2024'; ('2026-06', '2025-09') gives 'September 2025 - June 2026'.
 */
export function formatWhen(month: string, since?: string): string {
  if (!since || since === month) return formatMonth(month);
  const [from, to] = [formatMonth(since), formatMonth(month)];
  if (since.slice(0, 4) === month.slice(0, 4)) return `${from.split(' ')[0]} - ${to}`;
  return `${from} - ${to}`;
}

/** 1 gives '1 photo', 6 gives '6 photos'. */
export function photoCount(n: number): string {
  return `${n} ${n === 1 ? 'photo' : 'photos'}`;
}

/** "Caption. Photo: Credit", either part alone, or nothing when a photo has neither. */
export function captionText(photo: { caption?: string; credit?: string }): string | undefined {
  const credit = photo.credit ? `Photo: ${photo.credit}` : undefined;
  if (photo.caption && credit) return `${photo.caption}. ${credit}`;
  return photo.caption || credit;
}

/** The film looks a Shots photo can get (`shotsFilm` in site.yaml); scripts/lib/fuji.ts has the recipes. */
export const FILM_LOOKS = ['none', 'classic-chrome', 'eterna', 'classic-neg'] as const;
export type FilmLook = (typeof FILM_LOOKS)[number];

/**
 * Where a Shots photo's graded copy lives, as shots.yaml would write it:
 * `bun run grade` mirrors src/assets/shots into src/generated/shots.
 */
export function gradedFile(file: string): string {
  return file.startsWith('../assets/shots/') ? '../generated/shots/' + file.slice('../assets/shots/'.length) : file;
}
