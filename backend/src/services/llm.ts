import OpenAI from 'openai';
import type { LLMSummaryOutput } from '../models/types';
import { buildRetryPrompt } from './promptBuilder';
import { exceedsLimit } from './validator';

// OpenRouter hosts Claude (and other models) via an OpenAI-compatible API.
const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
const MODEL = process.env.LLM_MODEL ?? 'anthropic/claude-sonnet-4.5';
const MAX_TOKENS = 1024;
const MAX_API_RETRIES = 3;
const TIMEOUT_MS = parseInt(process.env.LLM_TIMEOUT_MS ?? '60000', 10);

let _client: OpenAI | null = null;
function getClient(): OpenAI {
  if (!_client) {
    _client = new OpenAI({
      apiKey: process.env.OPENROUTER_API_KEY,
      baseURL: OPENROUTER_BASE_URL,
      timeout: TIMEOUT_MS,
      defaultHeaders: {
        'HTTP-Referer': process.env.APP_URL ?? 'http://localhost:5173',
        'X-Title': 'Brightbeam Call Summary Tool',
      },
    });
  }
  return _client;
}

// OpenAI function-calling schema (equivalent to Anthropic's tool_use input_schema)
const SUBMIT_SUMMARY_FUNCTION: OpenAI.FunctionDefinition = {
  name: 'submit_summary',
  description: 'Submit the structured call summary extracted from the transcript.',
  parameters: {
    type: 'object',
    properties: {
      summary: {
        type: 'string',
        description: 'The formatted call summary following the required output format. Must be ≤1500 characters.',
      },
      sentiment: {
        type: 'string',
        enum: ['positive', 'neutral', 'frustrated', 'negative'],
        description: 'Overall caller sentiment observed during the call.',
      },
      topics: {
        type: 'array',
        items: { type: 'string' },
        description: 'Main topics discussed (e.g. "liability", "vehicle damage", "injury", "settlement").',
      },
      caller_type: {
        type: 'string',
        enum: ['policyholder', 'solicitor', 'third_party', 'insurance_rep', 'family_member', 'unknown'],
        description: 'Role/type of the caller.',
      },
      caller_name: {
        anyOf: [{ type: 'string' }, { type: 'null' }],
        description: 'Full name of the caller if mentioned in the transcript, null otherwise.',
      },
    },
    required: ['summary', 'sentiment', 'topics', 'caller_type', 'caller_name'],
  },
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callAPI(
  systemPrompt: string,
  userMessage: string,
): Promise<LLMSummaryOutput> {
  const client = getClient();
  let lastError: unknown;

  for (let attempt = 0; attempt < MAX_API_RETRIES; attempt++) {
    try {
      const response = await client.chat.completions.create({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userMessage },
        ],
        tools: [{ type: 'function', function: SUBMIT_SUMMARY_FUNCTION }],
        tool_choice: { type: 'function', function: { name: 'submit_summary' } },
      });

      const toolCall = response.choices[0]?.message?.tool_calls?.[0];
      if (!toolCall || toolCall.type !== 'function') {
        throw new Error('Model did not invoke the submit_summary function');
      }

      return JSON.parse(toolCall.function.arguments) as LLMSummaryOutput;
    } catch (err) {
      lastError = err;
      const status = (err as { status?: number }).status;
      const retryable = status === 429 || (status !== undefined && status >= 500);

      if (retryable && attempt < MAX_API_RETRIES - 1) {
        await sleep(Math.pow(2, attempt) * 1000);
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}

export async function summariseTranscript(
  transcript: string,
  systemPrompt: string,
): Promise<LLMSummaryOutput> {
  const result = await callAPI(systemPrompt, transcript);

  if (exceedsLimit(result.summary)) {
    const retryUserMessage =
      transcript + '\n\n' + buildRetryPrompt(result.summary, result.summary.length);
    return callAPI(systemPrompt, retryUserMessage);
  }

  return result;
}
