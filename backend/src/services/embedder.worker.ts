import { parentPort } from 'worker_threads';

const MODEL_NAME = 'Xenova/all-MiniLM-L6-v2';

let pipelineInstance: unknown = null;

async function getPipeline(): Promise<(text: string, opts: Record<string, unknown>) => Promise<{ data: Float32Array }>> {
  if (!pipelineInstance) {
    const { pipeline } = await import('@xenova/transformers' as string as never) as {
      pipeline: (task: string, model: string) => Promise<unknown>;
    };
    pipelineInstance = await pipeline('feature-extraction', MODEL_NAME);
  }
  return pipelineInstance as (text: string, opts: Record<string, unknown>) => Promise<{ data: Float32Array }>;
}

parentPort!.on('message', async ({ id, text }: { id: number; text: string }) => {
  try {
    const pipe = await getPipeline();
    const output = await pipe(text.slice(0, 2048), { pooling: 'mean', normalize: true });
    parentPort!.postMessage({ id, vector: Array.from(output.data) });
  } catch (err) {
    parentPort!.postMessage({ id, error: (err as Error).message });
  }
});
