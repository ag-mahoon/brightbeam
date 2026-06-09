import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock openai SDK before importing the module under test
vi.mock('openai', () => {
  const mockCreate = vi.fn();
  class FakeOpenAI {
    chat = { completions: { create: mockCreate } };
  }
  return { default: FakeOpenAI };
});

// Mock validator
vi.mock('../../src/services/validator', () => ({
  exceedsLimit: vi.fn().mockReturnValue(false),
  validate: vi.fn().mockReturnValue({ valid: true, char_count: 100, issues: [] }),
}));

// Mock promptBuilder
vi.mock('../../src/services/promptBuilder', () => ({
  buildRetryPrompt: vi.fn().mockReturnValue('RETRY_PROMPT'),
  buildSystemPrompt: vi.fn().mockReturnValue('SYSTEM_PROMPT'),
}));

import OpenAI from 'openai';
import { summariseTranscript } from '../../src/services/llm';
import { exceedsLimit } from '../../src/services/validator';

const MOCK_OUTPUT = {
  summary: 'Caller: Mrs Doe, policyholder, inbound\n\nSubject:\nTest call\n\nExecutive Summary:\nSummary here.\n\nNext Steps:\nBrightbeam: Action\nOther: None',
  sentiment: 'positive',
  topics: ['vehicle damage'],
  caller_type: 'policyholder',
  caller_name: 'Mrs Doe',
};

function makeSuccessResponse(output: typeof MOCK_OUTPUT) {
  return {
    choices: [{
      message: {
        tool_calls: [{
          type: 'function',
          function: {
            name: 'submit_summary',
            arguments: JSON.stringify(output),
          },
        }],
      },
    }],
  };
}

function getMockCreate() {
  const FakeOpenAI = OpenAI as unknown as new () => {
    chat: { completions: { create: ReturnType<typeof vi.fn> } };
  };
  return new FakeOpenAI().chat.completions.create;
}

describe('summariseTranscript', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(exceedsLimit).mockReturnValue(false);
  });

  it('returns LLMSummaryOutput on success', async () => {
    getMockCreate().mockResolvedValueOnce(makeSuccessResponse(MOCK_OUTPUT));

    const result = await summariseTranscript('transcript text', 'system prompt');
    expect(result).toHaveProperty('summary');
    expect(result).toHaveProperty('sentiment');
    expect(result).toHaveProperty('topics');
    expect(result).toHaveProperty('caller_type');
  });

  it('returns correct field values', async () => {
    getMockCreate().mockResolvedValueOnce(makeSuccessResponse(MOCK_OUTPUT));

    const result = await summariseTranscript('transcript text', 'system prompt');
    expect(result.sentiment).toBe('positive');
    expect(result.caller_type).toBe('policyholder');
    expect(result.topics).toContain('vehicle damage');
  });

  it('calls retry when summary exceeds limit', async () => {
    vi.mocked(exceedsLimit).mockReturnValueOnce(true).mockReturnValueOnce(false);

    const shortOutput = { ...MOCK_OUTPUT };
    const longOutput = { ...MOCK_OUTPUT, summary: 'x'.repeat(1600) };

    const mockCreate = getMockCreate();
    mockCreate
      .mockResolvedValueOnce(makeSuccessResponse(longOutput))
      .mockResolvedValueOnce(makeSuccessResponse(shortOutput));

    const result = await summariseTranscript('transcript', 'system');
    expect(mockCreate).toHaveBeenCalledTimes(2);
    expect(result.summary).toBe(shortOutput.summary);
  });

  it('throws when model returns no tool call', async () => {
    getMockCreate().mockResolvedValueOnce({ choices: [{ message: {} }] });

    await expect(summariseTranscript('x', 'y')).rejects.toThrow(
      'Model did not invoke the submit_summary function',
    );
  });
});
