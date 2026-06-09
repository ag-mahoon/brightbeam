import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db/client';
import { embed, cosineSimilarity, serializeVector, deserializeVector } from '../services/embedder';
import type {
  StoredSummary,
  Sentiment,
  CallerType,
  CallDirection,
  Quality,
  DashboardStats,
  SemanticSearchResult,
  Period,
} from '../models/types';

interface RawSummary {
  uuid: string;
  transcript: string;
  summary: string;
  sentiment: string;
  topics: string;
  caller_type: string;
  caller_name: string | null;
  call_direction: string;
  char_count: number;
  quality: string;
  created_at: string;
}

function toStoredSummary(row: RawSummary): StoredSummary {
  return {
    id: row.uuid,
    transcript: row.transcript,
    summary: row.summary,
    sentiment: row.sentiment as Sentiment,
    topics: JSON.parse(row.topics || '[]'),
    caller_type: row.caller_type as CallerType,
    caller_name: row.caller_name,
    call_direction: row.call_direction as CallDirection,
    char_count: row.char_count,
    quality: row.quality as Quality,
    created_at: row.created_at,
  };
}

export async function insertSummary(
  transcript: string,
  summary: string,
  sentiment: Sentiment,
  topics: string[],
  caller_type: CallerType,
  caller_name: string | null,
  call_direction: CallDirection,
): Promise<StoredSummary> {
  const db = getDb();
  const id = uuidv4();
  const char_count = summary.length;

  db.prepare(
    `INSERT INTO summaries
       (uuid, transcript, summary, sentiment, topics, caller_type, caller_name,
        call_direction, char_count, quality)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'unreviewed')`,
  ).run(
    id,
    transcript,
    summary,
    sentiment,
    JSON.stringify(topics),
    caller_type,
    caller_name,
    call_direction,
    char_count,
  );

  // Store embedding (try sqlite-vec, fall back to embeddings table)
  const vector = await embed(transcript);
  const serialized = Buffer.from(serializeVector(vector).buffer).toString('base64');

  try {
    db.prepare(`INSERT INTO vec_summaries (rowid, embedding) VALUES (last_insert_rowid(), ?)`).run(
      serializeVector(vector),
    );
  } catch {
    db.prepare(
      `INSERT OR REPLACE INTO embeddings (uuid, table_ref, vector) VALUES (?, 'summaries', ?)`,
    ).run(id, serialized);
  }

  return getSummaryById(id) as unknown as StoredSummary;
}

export function getSummaryById(id: string): StoredSummary | null {
  const db = getDb();
  const row = db.prepare(`SELECT * FROM summaries WHERE uuid = ?`).get(id) as RawSummary | undefined;
  return row ? toStoredSummary(row) : null;
}

export function updateSummaryQuality(
  id: string,
  quality: Quality,
): boolean {
  const db = getDb();
  const result = db
    .prepare(`UPDATE summaries SET quality = ? WHERE uuid = ?`)
    .run(quality, id);
  return result.changes > 0;
}

function periodFilter(period: Period): string {
  if (period === '7d') return `AND created_at >= datetime('now', '-7 days')`;
  if (period === '30d') return `AND created_at >= datetime('now', '-30 days')`;
  return '';
}

export function getDashboardStats(period: Period = 'all'): DashboardStats {
  const db = getDb();
  const pf = periodFilter(period);

  const totals = db.prepare(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN char_count <= 1500 THEN 1 ELSE 0 END) as within_limit,
      AVG(char_count) as avg_chars,
      SUM(CASE WHEN quality = 'unreviewed' OR quality = 'needs_work' THEN 1 ELSE 0 END) as needs_review
    FROM summaries WHERE 1=1 ${pf}
  `).get() as {
    total: number;
    within_limit: number;
    avg_chars: number;
    needs_review: number;
  };

  const sentimentRows = db.prepare(`
    SELECT sentiment, COUNT(*) as count FROM summaries WHERE 1=1 ${pf} GROUP BY sentiment
  `).all() as { sentiment: string; count: number }[];

  const callerTypeRows = db.prepare(`
    SELECT caller_type, COUNT(*) as count FROM summaries WHERE 1=1 ${pf} GROUP BY caller_type
  `).all() as { caller_type: string; count: number }[];

  const directionRows = db.prepare(`
    SELECT call_direction, COUNT(*) as count FROM summaries WHERE 1=1 ${pf} GROUP BY call_direction
  `).all() as { call_direction: string; count: number }[];

  const topicsRows = db.prepare(`
    SELECT topics FROM summaries WHERE 1=1 ${pf}
  `).all() as { topics: string }[];

  // Flatten topics JSON arrays and count occurrences
  const topicCounts: Record<string, number> = {};
  for (const row of topicsRows) {
    try {
      const topics = JSON.parse(row.topics || '[]') as string[];
      for (const t of topics) {
        topicCounts[t] = (topicCounts[t] ?? 0) + 1;
      }
    } catch {
      // skip malformed
    }
  }

  const volumeRows = db.prepare(`
    SELECT date(created_at) as date, COUNT(*) as count
    FROM summaries WHERE 1=1 ${pf}
    GROUP BY date(created_at)
    ORDER BY date ASC
  `).all() as { date: string; count: number }[];

  const total = totals.total ?? 0;
  const within_limit = totals.within_limit ?? 0;

  return {
    total,
    within_limit,
    within_limit_pct: total > 0 ? Math.round((within_limit / total) * 100) : 0,
    avg_chars: Math.round(totals.avg_chars ?? 0),
    needs_review: totals.needs_review ?? 0,
    sentiment_breakdown: Object.fromEntries(sentimentRows.map((r) => [r.sentiment, r.count])),
    caller_type_breakdown: Object.fromEntries(callerTypeRows.map((r) => [r.caller_type, r.count])),
    direction_breakdown: Object.fromEntries(directionRows.map((r) => [r.call_direction, r.count])),
    topic_distribution: Object.entries(topicCounts)
      .map(([topic, count]) => ({ topic, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 20),
    volume_by_day: volumeRows,
  };
}

export async function semanticSearch(
  query: string,
  limit = 10,
): Promise<SemanticSearchResult[]> {
  const db = getDb();
  const queryVec = await embed(query);

  // Try sqlite-vec KNN first
  try {
    const rows = db.prepare(
      `SELECT s.*, v.distance
       FROM vec_summaries v
       JOIN summaries s ON s.rowid = v.rowid
       ORDER BY v.embedding <-> ?
       LIMIT ?`,
    ).all(serializeVector(queryVec), limit) as (RawSummary & { distance: number })[];

    if (rows.length > 0) {
      return rows.map((r) => ({
        id: r.uuid,
        summary: r.summary,
        caller_type: r.caller_type as CallerType,
        sentiment: r.sentiment as Sentiment,
        topics: JSON.parse(r.topics || '[]'),
        call_direction: r.call_direction as CallDirection,
        created_at: r.created_at,
        similarity_score: 1 - r.distance,
      }));
    }
  } catch {
    // Fall through to in-memory
  }

  // In-memory cosine similarity fallback
  const allRows = db.prepare(`SELECT * FROM summaries`).all() as RawSummary[];
  if (allRows.length === 0) return [];

  const withScores = await Promise.all(
    allRows.map(async (row) => {
      const stored = db
        .prepare(`SELECT vector FROM embeddings WHERE uuid = ? AND table_ref = 'summaries'`)
        .get(row.uuid) as { vector: string } | undefined;

      let vec: number[];
      if (stored) {
        vec = deserializeVector(
          new Float32Array(Buffer.from(stored.vector, 'base64').buffer),
        );
      } else {
        vec = await embed(row.transcript);
      }

      return { row, score: cosineSimilarity(queryVec, vec) };
    }),
  );

  return withScores
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ row, score }) => ({
      id: row.uuid,
      summary: row.summary,
      caller_type: row.caller_type as CallerType,
      sentiment: row.sentiment as Sentiment,
      topics: JSON.parse(row.topics || '[]'),
      call_direction: row.call_direction as CallDirection,
      created_at: row.created_at,
      similarity_score: score,
    }));
}
