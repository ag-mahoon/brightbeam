import { describe, it, expect } from 'vitest';
import { buildSystemPrompt, buildRetryPrompt } from '../../src/services/promptBuilder';
import type { Example, TranscriptMetadata } from '../../src/models/types';

const METADATA: TranscriptMetadata = {
  direction: 'inbound',
  duration: '00:05:00',
  internalParticipants: ['Agent Smith'],
  externalParticipants: ['Mrs Doe'],
  interactionId: 'TEST-001',
  startTime: null,
};

const GOOD_EXAMPLE: Example = {
  id: 'ex1',
  transcript: 'Transcript content here',
  summary: 'Caller: Mrs Doe, policyholder, inbound\n\nSubject:\nTest\n\nExecutive Summary:\nSummary.\n\nNext Steps:\nBrightbeam: Follow up\nOther: None',
  quality: 'good',
  feedback: null,
  created_at: new Date().toISOString(),
};

const BAD_EXAMPLE: Example = {
  id: 'ex2',
  transcript: 'Another transcript',
  summary: 'Bad summary missing sections',
  quality: 'bad',
  feedback: 'Missing required sections and exceeded character limit',
  created_at: new Date().toISOString(),
};

describe('buildSystemPrompt', () => {
  it('includes company name Brightbeam', () => {
    const prompt = buildSystemPrompt([], METADATA);
    expect(prompt).toContain('Brightbeam');
  });

  it('includes required format spec sections', () => {
    const prompt = buildSystemPrompt([], METADATA);
    expect(prompt).toContain('Caller:');
    expect(prompt).toContain('Subject:');
    expect(prompt).toContain('Executive Summary:');
    expect(prompt).toContain('Next Steps:');
  });

  it('includes direction hint for known direction', () => {
    const prompt = buildSystemPrompt([], METADATA);
    expect(prompt.toLowerCase()).toContain('inbound');
  });

  it('includes good example with correct label', () => {
    const prompt = buildSystemPrompt([GOOD_EXAMPLE], METADATA);
    expect(prompt).toContain('GOOD EXAMPLE');
    expect(prompt).toContain(GOOD_EXAMPLE.transcript);
  });

  it('includes bad example with feedback label', () => {
    const prompt = buildSystemPrompt([BAD_EXAMPLE], METADATA);
    expect(prompt).toContain('BAD EXAMPLE');
    expect(prompt).toContain(BAD_EXAMPLE.feedback!);
  });

  it('works with no examples', () => {
    const prompt = buildSystemPrompt([], METADATA);
    expect(prompt).not.toContain('Few-Shot Examples');
  });

  it('includes character limit rule', () => {
    const prompt = buildSystemPrompt([], METADATA);
    expect(prompt).toContain('1,500');
  });
});

describe('buildRetryPrompt', () => {
  it('includes the char count', () => {
    const msg = buildRetryPrompt('some long summary', 1600);
    expect(msg).toContain('1600');
  });

  it('includes the previous summary', () => {
    const prev = 'some long summary text here';
    const msg = buildRetryPrompt(prev, 1600);
    expect(msg).toContain(prev);
  });

  it('mentions 1,500 character limit', () => {
    const msg = buildRetryPrompt('x', 1600);
    expect(msg).toContain('1,500');
  });
});
