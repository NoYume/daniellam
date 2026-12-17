import { defineCollection } from 'astro:content';
import { file, glob, type Loader } from 'astro/loaders';
import { z } from 'astro/zod';
import { LINE_ART_KEYS } from './lib/lineart-keys';
import { FILM_LOOKS, gradedFile } from './lib/shots';

/**
 * Astro's file() loader, plus each entry's `position` in the file. Astro
 * returns entries sorted by id, and these lists show in file order
 * (read them with getOrdered from src/lib/content.ts).
 */
function orderedFile(fileName: string): Loader {
  const loader = file(fileName);
  return {
    ...loader,
    load: (context) => {
      let position = 0;
      return loader.load({
        ...context,
        parseData: (props) => context.parseData({ ...props, data: { ...props.data, position: position++ } }),
      });
    },
  };
}
const position = z.number();

const site = defineCollection({
  loader: file('src/content/site.yaml'),
  schema: z.object({
    name: z.string(),
    educationLine: z.string(),
    roleLines: z.array(z.string()),
    email: z.email(),
    links: z.object({
      github: z.url(),
      linkedin: z.url(),
      scholar: z.url().optional(),
      resume: z.string(),
    }),
    subtitles: z.object({ research: z.string(), experience: z.string(), projects: z.string(), shots: z.string(), shotsPage: z.string() }),
    description: z.string(),
    // The film look every Shots photo gets (scripts/lib/fuji.ts); none shows them as shot.
    shotsFilm: z.enum(FILM_LOOKS).default('none'),
  }),
});

const about = defineCollection({
  loader: glob({ base: 'src/content', pattern: 'about.md' }),
  schema: ({ image }) =>
    z.object({
      lead: z.string(),
      headshot: image().optional(),
      headshotAlt: z.string().optional(),
      headshotCredit: z.string().optional(),
    }),
});

const recent = defineCollection({
  loader: orderedFile('src/content/recent.yaml'),
  schema: z.object({ position, date: z.coerce.string(), text: z.string(), link: z.url().optional() }),
});

const hero = defineCollection({
  loader: orderedFile('src/content/hero.yaml'),
  schema: z.object({
    position,
    file: z.string(),
    place: z.string().optional(),
    photographer: z.string(),
    source: z.url().optional(),
    alt: z.string(),
    focusX: z.number().min(0).max(100).optional(),
  }),
});

const research = defineCollection({
  loader: glob({ base: 'src/content/research', pattern: '*.md' }),
  schema: ({ image }) =>
    z.object({
      order: z.number(),
      tag: z.string(),
      kind: z.string(),
      title: z.string(),
      authors: z
        .array(z.object({ name: z.string(), me: z.boolean().default(false), equal: z.boolean().default(false) }))
        .optional(),
      summary: z.string(),
      myPart: z.string().optional(),
      links: z
        .object({ paper: z.url().optional(), website: z.url().optional(), code: z.url().optional(), bibtex: z.string().optional() })
        .optional(),
      media: z.union([
        z.object({ art: z.enum(LINE_ART_KEYS), caption: z.string() }),
        z.object({ video: z.string(), poster: image(), caption: z.string() }),
        z.object({ image: image(), alt: z.string(), caption: z.string() }),
      ]),
      publication: z.object({ venue: z.string(), venueFull: z.string(), year: z.number() }).optional(),
    }),
});

const experience = defineCollection({
  loader: glob({ base: 'src/content/experience', pattern: '*.md' }),
  schema: z.object({
    order: z.number(),
    company: z.string(),
    role: z.string(),
    dates: z.string(),
    place: z.string(),
    summary: z.string(),
    bullets: z.array(z.string()).min(2).max(3),
    art: z.enum(LINE_ART_KEYS),
  }),
});

const projects = defineCollection({
  loader: orderedFile('src/content/projects.yaml'),
  schema: z.object({
    position,
    name: z.string(),
    description: z.string(),
    tech: z.array(z.string()),
    // 2025, 2025-2026 or 2025-now. YAML reads a lone year as a number.
    years: z.coerce.string().regex(/^\d{4}(-(\d{4}|now))?$/),
    live: z.url().optional(),
    code: z.url(),
  }),
});

// One entry per trip, with its photos inside; the first photo is the cover. The lengths and the
// month format repeat rule 7 of scripts/check-content.ts, which words the problems: keep them in step.
const shots = defineCollection({
  loader: orderedFile('src/content/shots.yaml'),
  schema: ({ image }) =>
    z.object({
      position,
      name: z.string().min(1).max(24),
      // 2026-03. A stray number is read as text, so the regex rejects it with the format, not a type error.
      month: z.coerce.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
      // The first month, for a trip that spans more than one (`month` is the last).
      since: z.coerce.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
      note: z.string().max(70).optional(),
      mine: z.boolean().default(false),
      photos: z
        .array(
          z.object({
            // shots.yaml names the original; the page shows its graded copy (`bun run grade`).
            file: z.preprocess((f) => (typeof f === 'string' ? gradedFile(f) : f), image()),
            // This photo's film look, over site.yaml's shotsFilm. Read by `bun run grade`; checked here too.
            film: z.enum(FILM_LOOKS).optional(),
            alt: z.string().min(1),
            caption: z.string().max(60).optional(),
            credit: z.string().optional(),
            mine: z.boolean().default(false),
            teaser: z.boolean().default(false),
            // Covers only: where the wide band of a portrait cover sits, 0 (top) to 100 (bottom).
            focus: z.number().min(0).max(100).optional(),
          }),
        )
        .min(1),
    }),
});

// The log page's Now lists: one entry, `now`, with three lists of lines (src/lib/now.ts reads their links).
const line = z.array(z.string().min(1)).min(1);
const now = defineCollection({
  loader: file('src/content/now.yaml'),
  schema: z.object({
    updated: z.coerce.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    working: line,
    learning: line,
    interests: line,
  }),
});

export const collections = { site, about, recent, hero, research, experience, projects, shots, now };
