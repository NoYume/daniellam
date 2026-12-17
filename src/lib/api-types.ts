// JSON shapes the Worker's /api routes answer with, shared with the browser scripts.

export interface Track {
  name: string;
  /** All artists, joined with ", ". */
  artist: string;
  /** '' when the source doesn't name the album. */
  album: string;
  url: string;
  /** Spotify's 300 px and 64 px cover URLs; null when the source has none. */
  cover: { large: string; small: string } | null;
  /** A 30-second Apple preview, or null when Apple has none. */
  preview: string | null;
  nowPlaying: boolean;
  /** When the track was listened to, in ms; null while it is playing. */
  playedAt: number | null;
}

export interface NowPlaying {
  track: Track | null;
}

/** The log page's last 10 plays, the song playing now first. */
export interface Recent {
  tracks: Track[];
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
