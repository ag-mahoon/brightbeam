import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db/client';
import { embed, cosineSimilarity, serializeVector, deserializeVector } from '../services/embedder';
import type { Example, Quality } from '../models/types';

interface RawExample {
  uuid: string;
  transcript: string;
  summary: string;
  quality: string;
  feedback: string | null;
  created_at: string;
}

function toExample(row: RawExample): Example {
  return {
    id: row.uuid,
    transcript: row.transcript,
    summary: row.summary,
    quality: row.quality as Quality,
    feedback: row.feedback,
    created_at: row.created_at,
  };
}

export async function insertExample(
  transcript: string,
  summary: string,
  quality: Quality = 'good',
  feedback: string | null = null,
): Promise<Example> {
  const db = getDb();
  const id = uuidv4();

  db.prepare(
    `INSERT INTO examples (uuid, transcript, summary, quality, feedback)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(id, transcript, summary, quality, feedback);

  const vector = await embed(transcript);
  const serialized = Buffer.from(serializeVector(vector).buffer).toString('base64');

  // Try sqlite-vec insert first, fall back to embeddings table
  try {
    db.prepare(`INSERT INTO vec_examples (rowid, embedding) VALUES (last_insert_rowid(), ?)`).run(
      serializeVector(vector),
    );
  } catch {
    db.prepare(`INSERT OR REPLACE INTO embeddings (uuid, table_ref, vector) VALUES (?, 'examples', ?)`).run(
      id,
      serialized,
    );
  }

  return getExampleById(id) as unknown as Example;
}

export function getExampleById(id: string): Example | null {
  const db = getDb();
  const row = db.prepare(`SELECT * FROM examples WHERE uuid = ?`).get(id) as RawExample | undefined;
  return row ? toExample(row) : null;
}

export function getAllExamples(): Example[] {
  const db = getDb();
  const rows = db.prepare(`SELECT * FROM examples ORDER BY created_at DESC`).all() as RawExample[];
  return rows.map(toExample);
}

export async function getRelevantExamples(
  transcript: string,
  limit = 5,
): Promise<Example[]> {
  const db = getDb();
  const queryVec = await embed(transcript);

  // Try sqlite-vec KNN first
  try {
    const rows = db.prepare(
      `SELECT e.*, v.distance
       FROM vec_examples v
       JOIN examples e ON e.rowid = v.rowid
       ORDER BY v.embedding <-> ?
       LIMIT ?`,
    ).all(serializeVector(queryVec), limit) as RawExample[];
    if (rows.length > 0) return rows.map(toExample);
  } catch {
    // Fall through to in-memory cosine similarity
  }

  // In-memory cosine similarity fallback
  const allExamples = getAllExamples();
  if (allExamples.length === 0) return [];

  const withScores = await Promise.all(
    allExamples.map(async (ex) => {
      const stored = db
        .prepare(`SELECT vector FROM embeddings WHERE uuid = ? AND table_ref = 'examples'`)
        .get(ex.id) as { vector: string } | undefined;

      let vec: number[];
      if (stored) {
        vec = deserializeVector(
          new Float32Array(Buffer.from(stored.vector, 'base64').buffer),
        );
      } else {
        vec = await embed(ex.transcript);
      }

      return { ex, score: cosineSimilarity(queryVec, vec) };
    }),
  );

  return withScores
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((item) => item.ex);
}

export function updateExampleQuality(
  id: string,
  quality: Quality,
  feedback: string | null,
): boolean {
  const db = getDb();
  const result = db
    .prepare(`UPDATE examples SET quality = ?, feedback = ? WHERE uuid = ?`)
    .run(quality, feedback, id);
  return result.changes > 0;
}

export function deleteExample(id: string): boolean {
  const db = getDb();
  const result = db.prepare(`DELETE FROM examples WHERE uuid = ?`).run(id);
  db.prepare(`DELETE FROM embeddings WHERE uuid = ? AND table_ref = 'examples'`).run(id);
  return result.changes > 0;
}
