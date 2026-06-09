import type { FastifyPluginAsync } from 'fastify';
import { getDashboardStats, semanticSearch } from '../repositories/summariesRepo';
import type { Period } from '../models/types';

const reportsRoutes: FastifyPluginAsync = async (fastify) => {
  // GET /api/reports/stats?period=7d|30d|all
  fastify.get('/api/reports/stats', async (request, reply) => {
    const query = request.query as { period?: string };
    const period = (['7d', '30d', 'all'].includes(query.period ?? '')
      ? query.period
      : 'all') as Period;

    return reply.send(getDashboardStats(period));
  });

  // POST /api/reports/search — semantic similarity search
  fastify.post('/api/reports/search', async (request, reply) => {
    const body = request.body as { query?: string; limit?: number };

    if (!body.query || body.query.trim().length === 0) {
      return reply.status(400).send({ error: 'query is required' });
    }

    const limit = Math.min(body.limit ?? 10, 50);
    const results = await semanticSearch(body.query.trim(), limit);
    return reply.send({ results });
  });
};

export default reportsRoutes;
