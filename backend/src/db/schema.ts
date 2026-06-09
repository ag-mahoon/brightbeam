import { getDb } from './client';

export function initialiseSchema(): void {
  const db = getDb();

  // Load sqlite-vec extension for vector search
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const sqliteVec = require('sqlite-vec');
    sqliteVec.load(db);
  } catch {
    console.warn('sqlite-vec extension not loaded — vector search will use in-memory cosine similarity');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS examples (
      rowid   INTEGER PRIMARY KEY AUTOINCREMENT,
      uuid    TEXT    UNIQUE NOT NULL,
      transcript TEXT NOT NULL,
      summary    TEXT NOT NULL,
      quality    TEXT NOT NULL DEFAULT 'unreviewed',
      feedback   TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS summaries (
      rowid          INTEGER PRIMARY KEY AUTOINCREMENT,
      uuid           TEXT    UNIQUE NOT NULL,
      transcript     TEXT NOT NULL,
      summary        TEXT NOT NULL,
      sentiment      TEXT,
      topics         TEXT,
      caller_type    TEXT,
      caller_name    TEXT,
      call_direction TEXT,
      char_count     INTEGER,
      quality        TEXT NOT NULL DEFAULT 'unreviewed',
      created_at     DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS embeddings (
      uuid      TEXT PRIMARY KEY,
      table_ref TEXT NOT NULL,
      vector    TEXT NOT NULL
    );
  `);

  // sqlite-vec virtual tables for KNN search (created separately so schema init
  // still succeeds even when the extension is absent)
  try {
    db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS vec_examples  USING vec0(embedding float[384]);
      CREATE VIRTUAL TABLE IF NOT EXISTS vec_summaries USING vec0(embedding float[384]);
    `);
  } catch {
    // Extension absent — fallback to in-memory similarity in repos
  }
}
