// Gives every Shots photo its film look: the photo's own `film` in shots.yaml, or else
// `shotsFilm` in site.yaml. The originals in src/assets/shots stay as they are; graded copies go to
// src/generated/shots at the same paths, and the shots collection reads those
// (gradedFile in src/lib/shots.ts). With `shotsFilm: none` the copies are the
// originals. A photo is graded again only when it or its look changes.
// Run: bun run grade [--force]
import { existsSync } from 'node:fs';
import { copyFile, mkdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import sharp from 'sharp';
import { FILM_LOOKS, gradedFile, type FilmLook } from '../src/lib/shots';
import { applyLook } from './lib/fuji';

interface Trip {
  photos?: { file?: string; film?: string }[];
}

/** What each copy was made from: its look and the original's modification time. */
interface GradeJson {
  sources: Record<string, { look: FilmLook; mtime: number }>;
}

const isLook = (look: string): look is FilmLook => (FILM_LOOKS as readonly string[]).includes(look);

export async function readLook(root = process.cwd()): Promise<FilmLook> {
  const yaml = Bun.YAML.parse(await Bun.file(join(root, 'src/content/site.yaml')).text()) as { site?: { shotsFilm?: string } };
  const look = yaml.site?.shotsFilm ?? 'none';
  if (!isLook(look)) throw new Error(`shots-grade: shotsFilm in site.yaml is '${look}'; use one of ${FILM_LOOKS.join(', ')}`);
  return look;
}

/** Writes one graded copy. */
export async function gradePhoto(source: string, target: string, look: FilmLook): Promise<void> {
  await mkdir(dirname(target), { recursive: true });
  if (look === 'none') return copyFile(source, target);
  const { data, info } = await sharp(source).rotate().removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = applyLook({ data: new Uint8Array(data.buffer, data.byteOffset, data.length), width: info.width, height: info.height, channels: 3 }, look);
  // High quality: Astro encodes the AVIF and WebP sizes from this file.
  await sharp(out.data, { raw: { width: info.width, height: info.height, channels: 3 } }).jpeg({ quality: 95 }).toFile(target);
}

export async function gradeAll({ root = process.cwd(), force = false }: { root?: string; force?: boolean } = {}): Promise<{
  look: FilmLook;
  graded: number;
  skipped: number;
}> {
  const look = await readLook(root);
  const trips = Bun.YAML.parse(await Bun.file(join(root, 'src/content/shots.yaml')).text()) as Trip[];
  const photos = trips.flatMap((t) => (t.photos ?? []).filter((p): p is { file: string; film?: string } => !!p.file));
  const jsonPath = join(root, 'src/generated/shots.json');
  const previous: GradeJson | undefined = existsSync(jsonPath) ? await Bun.file(jsonPath).json() : undefined;

  const sources: GradeJson['sources'] = {};
  let graded = 0;
  let skipped = 0;
  for (const { file, film } of photos) {
    if (film !== undefined && !isLook(film)) {
      throw new Error(`shots-grade: ${file} has film '${film}' in shots.yaml; use one of ${FILM_LOOKS.join(', ')}`);
    }
    const own = film ?? look;
    const source = resolve(root, 'src/content', file);
    const target = resolve(root, 'src/content', gradedFile(file));
    try {
      const mtime = (await stat(source)).mtimeMs;
      sources[file] = { look: own, mtime };
      const before = previous?.sources?.[file];
      if (!force && before?.look === own && before.mtime === mtime && existsSync(target)) {
        skipped++;
        continue;
      }
      await gradePhoto(source, target, own);
      graded++;
    } catch (error) {
      throw new Error(`shots-grade: cannot grade ${file}: ${(error as Error).message}`);
    }
  }
  await mkdir(dirname(jsonPath), { recursive: true });
  await writeFile(jsonPath, JSON.stringify({ sources } satisfies GradeJson, null, 2) + '\n');
  return { look, graded, skipped };
}

if (import.meta.main) {
  const { look, graded, skipped } = await gradeAll({ force: process.argv.includes('--force') });
  console.log(`shots look ${look} unless a photo names its own: graded ${graded}, skipped ${skipped}`);
}
