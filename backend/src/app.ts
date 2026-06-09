import Fastify from 'fastify';
import type { FastifyRequest, FastifyReply } from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { initialiseSchema } from './db/schema';
import summariseRoutes from './routes/summarise';
import examplesRoutes from './routes/examples';
import reportsRoutes from './routes/reports';

const UNPROTECTED = new Set(['/health']);

function authHook(req: FastifyRequest, reply: FastifyReply, done: () => void) {
  if (UNPROTECTED.has(req.routeOptions.url ?? '')) return done();

  const apiKey = process.env.API_KEY;
  if (!apiKey) return done(); // auth disabled when key is not configured

  const provided = req.headers['x-api-key'];
  if (provided !== apiKey) {
    reply.status(401).send({ error: 'Invalid or missing API key.' });
    return;
  }
  done();
}

export async function buildApp() {
  const bodyLimit = parseInt(process.env.TRANSCRIPT_MAX_BYTES ?? '524288', 10); // default 512 KB
  const app = Fastify({ logger: true, bodyLimit });

  const corsOrigin: string | boolean = process.env.CORS_ORIGIN ?? true;
  await app.register(cors, {
    origin: corsOrigin,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  // Rate limiting — tighter on the LLM endpoint, generous on everything else
  await app.register(rateLimit, {
    global: true,
    max: parseInt(process.env.RATE_LIMIT_GLOBAL_MAX ?? '120', 10),
    timeWindow: '1 minute',
    errorResponseBuilder: () => ({
      error: 'Too many requests — please wait before trying again.',
    }),
  });

  // Auth — checked on every request except those in UNPROTECTED
  app.addHook('onRequest', authHook);

  // Health check (exempt from auth and rate limit)
  app.get('/health', { config: { rateLimit: false } }, async () => ({ status: 'ok' }));

  // Initialise DB schema (creates tables + vec virtual tables if sqlite-vec present)
  initialiseSchema();

  // Register feature routes
  await app.register(summariseRoutes);
  await app.register(examplesRoutes);
  await app.register(reportsRoutes);

  // Sanitised error handler — never leak stack traces or internal paths
  app.setErrorHandler((err, _request, reply) => {
    app.log.error(err);
    const statusCode = err.statusCode ?? 500;
    const isClientError = statusCode >= 400 && statusCode < 500;
    reply.status(statusCode).send({
      error: isClientError ? err.message : 'An unexpected error occurred. Please try again.',
    });
  });

  return app;
}
