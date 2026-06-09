import { Worker } from 'worker_threads';
import path from 'path';

const EMBEDDING_DIM = 384;
const POOL_SIZE = parseInt(process.env.EMBEDDER_WORKERS ?? '2', 10);

let workers: Worker[] = [];
const pending = new Map<number, { resolve: (v: number[]) => void; reject: (e: Error) => void }>();
let counter = 0;
let nextWorker = 0;

function createWorker(): Worker {
  // __filename ends in .ts when running under tsx (dev), .js when compiled (prod)
  const isTs = __filename.endsWith('.ts');
  const workerFile = path.resolve(
    __dirname,
    isTs ? 'embedder.worker.ts' : 'embedder.worker.js',
  );

  const worker = new Worker(workerFile, {
    execArgv: isTs ? ['--require', require.resolve('tsx/cjs')] : [],
  });

  worker.on('message', ({ id, vector, error }: { id: number; vector?: number[]; error?: string }) => {
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    if (error) p.reject(new Error(error));
    else p.resolve(vector!);
  });

  worker.on('error', (err) => console.error('Embedder worker error:', err));

  return worker;
}

function getPool(): Worker[] {
  if (workers.length === 0) {
    for (let i = 0; i < POOL_SIZE; i++) {
      workers.push(createWorker());
    }
  }
  return workers;
}

export function embed(text: string): Promise<number[]> {
  const pool = getPool();
  const id = counter++;
  const worker = pool[nextWorker++ % pool.length];
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, text });
  });
}

// Pre-load the model in all workers so the first real request isn't slow
export async function warmupEmbedders(): Promise<void> {
  const warmups = Array.from({ length: POOL_SIZE }, () => embed('warmup'));
  await Promise.all(warmups);
}

export function terminateWorkers(): void {
  for (const w of workers) w.terminate();
  workers = [];
  pending.clear();
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  return a.reduce((sum, val, i) => sum + val * b[i], 0);
}

export function serializeVector(v: number[]): Float32Array {
  return new Float32Array(v);
}

export function deserializeVector(f: Float32Array | number[]): number[] {
  return Array.from(f);
}

export { EMBEDDING_DIM };
