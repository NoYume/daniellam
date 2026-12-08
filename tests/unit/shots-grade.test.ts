import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { gradeAll } from '../../scripts/shots-grade';

// A throwaway site: site.yaml sets the default look, shots.yaml gives one photo its own.
let root: string;
const shotsYaml = (film: string) => `- id: t
  name: T
  month: 2026-01
  photos:
    - file: ../assets/shots/a.jpg
      alt: a
    - file: ../assets/shots/b.jpg
      alt: b
      film: ${film}
`;
const copy = (name: string) => readFile(join(root, 'src/generated/shots', name));
const source = (name: string) => readFile(join(root, 'src/assets/shots', name));

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'shots-grade-'));
  await mkdir(join(root, 'src/content'), { recursive: true });
  await mkdir(join(root, 'src/assets/shots'), { recursive: true });
  await writeFile(join(root, 'src/content/site.yaml'), 'site:\n  shotsFilm: classic-chrome\n');
  await writeFile(join(root, 'src/content/shots.yaml'), shotsYaml('none'));
  for (const name of ['a.jpg', 'b.jpg']) {
    await sharp({ create: { width: 16, height: 16, channels: 3, background: { r: 230, g: 90, b: 30 } } })
      .jpeg()
      .toFile(join(root, 'src/assets/shots', name));
  }
});
afterAll(() => rm(root, { recursive: true, force: true }));

describe('gradeAll', () => {
  test("a photo's own film wins over site.yaml's", async () => {
    expect(await gradeAll({ root })).toMatchObject({ graded: 2, skipped: 0 });
    // b says none, so its copy is the original; a takes the site's Classic Chrome.
    expect((await copy('b.jpg')).equals(await source('b.jpg'))).toBe(true);
    expect((await copy('a.jpg')).equals(await source('a.jpg'))).toBe(false);
    const json = JSON.parse(await readFile(join(root, 'src/generated/shots.json'), 'utf8'));
    expect(json.sources['../assets/shots/a.jpg'].look).toBe('classic-chrome');
    expect(json.sources['../assets/shots/b.jpg'].look).toBe('none');
  });

  test('a rerun skips unchanged photos, and a changed film regrades only that photo', async () => {
    expect(await gradeAll({ root })).toMatchObject({ graded: 0, skipped: 2 });
    await writeFile(join(root, 'src/content/shots.yaml'), shotsYaml('classic-neg'));
    expect(await gradeAll({ root })).toMatchObject({ graded: 1, skipped: 1 });
    expect((await copy('b.jpg')).equals(await source('b.jpg'))).toBe(false);
  });

  test('an unknown film stops the run and names the photo', async () => {
    await writeFile(join(root, 'src/content/shots.yaml'), shotsYaml('velvia'));
    await expect(gradeAll({ root })).rejects.toThrow(/b\.jpg.*velvia/);
  });
});
