// JSON shapes the Worker's /api routes answer with, shared with the browser scripts.

export interface Track {
  name: string;
  artist: string;
  url: string;
  nowPlaying: boolean;
  /** When the track was listened to, in ms; null while it is playing. */
  playedAt: number | null;
}

export interface NowPlaying {
  track: Track | null;
}

export interface Previous {
  city: string | null;
  country: string | null;
  at: number;
}

export interface Visit {
  count: number;
  previous: Previous | null;
}
