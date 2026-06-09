import 'dotenv/config';
import { validateEnv } from './config';
import { buildApp } from './app';
import { closeDb } from './db/client';
import { warmupEmbedders, terminateWorkers } from './services/embedder';

validateEnv();

const PORT = parseInt(process.env.PORT ?? '3000', 10);

async function start() {
  const app = await buildApp();

  const shutdown = async (signal: string) => {
    app.log.info(`Received ${signal} — shutting down`);
    await app.close();
    terminateWorkers();
    closeDb();
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT',  () => shutdown('SIGINT'));

  try {
    await app.listen({ port: PORT, host: '0.0.0.0' });
    console.log(`Brightbeam backend listening on port ${PORT}`);
    console.log('Warming up embedder workers...');
    await warmupEmbedders();
    console.log('Embedder workers ready.');
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

start();
