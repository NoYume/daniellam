// The Worker's bindings. Hand-written, so the project needs no
// @cloudflare/workers-types; only the parts of D1 the Worker calls are listed.

export interface D1Stmt {
  bind(...values: unknown[]): D1Stmt;
  first<T>(): Promise<T | null>;
  run(): Promise<unknown>;
  all<T>(): Promise<{ results: T[] }>;
}

export interface D1Like {
  prepare(sql: string): D1Stmt;
  batch<T>(stmts: D1Stmt[]): Promise<{ results: T[] }[]>;
}

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  DB: D1Like;
  /** A Worker secret (a ListenBrainz user token); missing in local runs without .env. */
  LISTEN_BRAINZ_API_KEY?: string;
  LISTEN_BRAINZ_USER: string;
  SPOTIFY_CLIENT_ID: string;
  /** A Worker secret; missing in local runs without it in .env. */
  SPOTIFY_CLIENT_SECRET?: string;
  /** The only Spotify account the sign-in accepts. */
  SPOTIFY_USER_ID: string;
  /** Where the daily job's reminder emails go. */
  REMINDER_TO: string;
  /** The send_email binding; missing in unit tests that don't send. */
  EMAIL?: { send(message: { to: string; from: string; subject: string; text: string }): Promise<unknown> };
  /** Local checks only (`wrangler dev --var COUNT_ANY_HOST:1`); never set in wrangler.jsonc. */
  COUNT_ANY_HOST?: string;
}
