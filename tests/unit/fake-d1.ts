// A D1 stand-in over in-memory SQLite, so the Worker's real SQL runs in tests.
import { Database } from 'bun:sqlite';
import type { D1Like, D1Stmt } from '../../worker/env';

type Bindable = string | number | bigint | boolean | null;

export function fakeD1(): D1Like & { db: Database } {
  const db = new Database(':memory:');
  const stmt = (sql: string, values: Bindable[] = []): D1Stmt & { exec(): unknown[] } => ({
    bind: (...v: unknown[]) => stmt(sql, v as Bindable[]),
    first: async <T>() => (db.query(sql).get(...values) as T | null) ?? null,
    run: async () => db.query(sql).run(...values),
    all: async <T>() => ({ results: db.query(sql).all(...values) as T[] }),
    exec: () => db.query(sql).all(...values),
  });
  return {
    db,
    prepare: (sql) => stmt(sql),
    // D1 runs a batch as one transaction.
    batch: async <T>(stmts: D1Stmt[]) =>
      db.transaction(() =>
        stmts.map((s) => ({ results: (s as ReturnType<typeof stmt>).exec() as T[] })),
      )(),
  };
}
