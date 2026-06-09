import type { FastifyPluginAsync } from 'fastify';
import { parseTranscript } from '../services/transcriptParser';
import { buildSystemPrompt } from '../services/promptBuilder';
import { summariseTranscript } from '../services/llm';
import { validate } from '../services/validator';
import { getRelevantExamples } from '../repositories/examplesRepo';
import { insertSummary, getSummaryById } from '../repositories/summariesRepo';
import type { SummariseResponse } from '../models/types';
import { toPublicSummary } from '../models/types';

const summariseRoutes: FastifyPluginAsync = async (fastify) => {
  // POST /api/summarise — JSON body: { transcript: string }
  const summariseMax = parseInt(process.env.RATE_LIMIT_SUMMARISE_MAX ?? '20', 10);
  fastify.post('/api/summarise', { config: { rateLimit: { max: summariseMax, timeWindow: '1 minute' } } }, async (request, reply) => {
    const body = request.body as { transcript?: string } | null;
    if (!body?.transcript) {
      return reply.status(400).send({ error: 'Missing transcript field in request body' });
    }
    const rawTranscript = body.transcript.trim();
    if (rawTranscript.length < 20) {
      return reply.status(400).send({ error: 'Transcript is too short to summarise' });
    }

    const parsed = parseTranscript(rawTranscript);
    const textForLLM = parsed.cleanedText || rawTranscript;

    // Retrieve semantically similar examples for few-shot prompting
    const examples = await getRelevantExamples(textForLLM, 5);

    const systemPrompt = buildSystemPrompt(examples, parsed.metadata);
    const llmOutput = await summariseTranscript(textForLLM, systemPrompt);

    const validation = validate(llmOutput.summary);

    const stored = await insertSummary(
      rawTranscript,
      llmOutput.summary,
      llmOutput.sentiment,
      llmOutput.topics,
      llmOutput.caller_type,
      llmOutput.caller_name,
      parsed.metadata.direction,
    );

    const response: SummariseResponse = {
      summary: toPublicSummary(stored),
      validation,
    };

    return reply.status(200).send(response);
  });

  // GET /api/summaries — paginated list of stored summaries
  fastify.get('/api/summaries', async (request, reply) => {
    const { getDb } = await import('../db/client');
    const db = getDb();
    const query = request.query as { limit?: string; offset?: string };
    const limit = Math.min(parseInt(query.limit ?? '20', 10), 100);
    const offset = parseInt(query.offset ?? '0', 10);

    const rows = db.prepare(
      `SELECT uuid, summary, sentiment, topics, caller_type, caller_name,
              call_direction, char_count, quality, created_at
       FROM summaries ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    ).all(limit, offset) as {
      uuid: string;
      summary: string;
      sentiment: string;
      topics: string;
      caller_type: string;
      caller_name: string | null;
      call_direction: string;
      char_count: number;
      quality: string;
      created_at: string;
    }[];

    const total = (db.prepare(`SELECT COUNT(*) as c FROM summaries`).get() as { c: number }).c;

    return reply.send({
      total,
      items: rows.map((r) => ({ ...r, topics: JSON.parse(r.topics || '[]') })),
    });
  });

  // GET /api/summaries/:id
  fastify.get('/api/summaries/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const summary = getSummaryById(id);
    if (!summary) return reply.status(404).send({ error: 'Not found' });
    return reply.send(toPublicSummary(summary));
  });

  // PATCH /api/summaries/:id/feedback — mark quality, optionally promote to example
  fastify.patch('/api/summaries/:id/feedback', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as {
      quality?: string;
      promote_to_example?: boolean;
      feedback?: string;
    };

    const summary = getSummaryById(id);
    if (!summary) return reply.status(404).send({ error: 'Not found' });

    if (body.quality) {
      const { updateSummaryQuality } = await import('../repositories/summariesRepo');
      updateSummaryQuality(id, body.quality as import('../models/types').Quality);
    }

    if (body.promote_to_example) {
      const { insertExample } = await import('../repositories/examplesRepo');
      await insertExample(
        summary.transcript,
        summary.summary,
        (body.quality as import('../models/types').Quality) ?? 'good',
        body.feedback ?? null,
      );
    }

    return reply.send({ ok: true });
  });
};

export default summariseRoutes;
