import type { FastifyPluginAsync } from 'fastify';
import {
  getAllExamples,
  getExampleById,
  insertExample,
  updateExampleQuality,
  deleteExample,
} from '../repositories/examplesRepo';
import type { Quality } from '../models/types';

const examplesRoutes: FastifyPluginAsync = async (fastify) => {
  // GET /api/examples — list all examples
  fastify.get('/api/examples', async (_request, reply) => {
    return reply.send(getAllExamples());
  });

  // GET /api/examples/:id
  fastify.get('/api/examples/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const example = getExampleById(id);
    if (!example) return reply.status(404).send({ error: 'Not found' });
    return reply.send(example);
  });

  // POST /api/examples — create a new example manually
  fastify.post('/api/examples', async (request, reply) => {
    const body = request.body as {
      transcript?: string;
      summary?: string;
      quality?: Quality;
      feedback?: string;
    };

    if (!body.transcript || !body.summary) {
      return reply.status(400).send({ error: 'transcript and summary are required' });
    }

    const example = await insertExample(
      body.transcript,
      body.summary,
      body.quality ?? 'good',
      body.feedback ?? null,
    );

    return reply.status(201).send(example);
  });

  // PATCH /api/examples/:id — update quality/feedback
  fastify.patch('/api/examples/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as { quality?: Quality; feedback?: string };

    if (!body.quality) {
      return reply.status(400).send({ error: 'quality is required' });
    }

    const updated = updateExampleQuality(id, body.quality, body.feedback ?? null);
    if (!updated) return reply.status(404).send({ error: 'Not found' });

    return reply.send(getExampleById(id));
  });

  // DELETE /api/examples/:id
  fastify.delete('/api/examples/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const deleted = deleteExample(id);
    if (!deleted) return reply.status(404).send({ error: 'Not found' });
    return reply.status(204).send();
  });
};

export default examplesRoutes;
