// The hero photo the browser tests expect. pinRandom makes the hero show the
// first photo in src/content/hero.yaml, so when a different photo comes
// first, update it here (its haze is in src/generated/hero.json).

export const FIRST_PHOTO = {
  id: 'tokyo-minato',
  alt: 'Tokyo at night from above, Tokyo Tower lit among blue city lights',
  credit: 'Minato, Tokyo. Photo: Takashi Miyazaki',
  source: 'https://unsplash.com/photos/aerial-view-of-city-buildings-during-night-time-64ajtpEzlYc',
  haze: 'denim',
};

// A photo with `focusX` in hero.yaml: its place in the list, the list's length and the value.
export const FOCUS_PHOTO = { id: 'chongqing-bridge', index: 2, count: 5, focusX: 85 };
