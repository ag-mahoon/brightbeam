import { describe, it, expect } from 'vitest';
import { parseTranscript } from '../../src/services/transcriptParser';

// Without colon suffix (original format)
const SAMPLE_TRANSCRIPT = `Direction\tinbound
Transcript Duration\t00:04:22
Internal Participant(s)\tJohn Smith
External Participant(s)\tMrs Jane Doe
Interaction Id\tABC123
Transcript Start Time\t2024-01-15 09:30:00
Date/Time\tParticipant Type\tName\tText
09:30:00\tExternal\tMrs Jane Doe\tHello I'm calling about my claim
09:30:10\tInternal\tJohn Smith\tGood morning, how can I help?
09:30:20\tExternal\tMrs Jane Doe\tI need to discuss my vehicle damage`;

// With colon suffix — the actual format used in the supplied transcript files
const REAL_FORMAT_TRANSCRIPT = `Interaction Type:\tCall
Direction:\tInbound
Transcript Duration:\t00:04:22
Internal Participant(s):\tJohn Smith
External Participant(s):\tMrs Jane Doe
Interaction ID:\tABC123
Transcript Start Time:\t2024-01-15 09:30:00
Date/Time\tParticipant Type\tParticipant\tText
09:30:00\tExternal\tMrs Jane Doe\tHello I'm calling about my claim
09:30:10\tInternal\tJohn Smith\tGood morning, how can I help?`;

describe('parseTranscript', () => {
  it('extracts direction from header', () => {
    const result = parseTranscript(SAMPLE_TRANSCRIPT);
    expect(result.metadata.direction).toBe('inbound');
  });

  it('extracts duration', () => {
    const result = parseTranscript(SAMPLE_TRANSCRIPT);
    expect(result.metadata.duration).toBe('00:04:22');
  });

  it('extracts internal participants', () => {
    const result = parseTranscript(SAMPLE_TRANSCRIPT);
    expect(result.metadata.internalParticipants).toContain('John Smith');
  });

  it('extracts external participants', () => {
    const result = parseTranscript(SAMPLE_TRANSCRIPT);
    expect(result.metadata.externalParticipants).toContain('Mrs Jane Doe');
  });

  it('extracts interaction id', () => {
    const result = parseTranscript(SAMPLE_TRANSCRIPT);
    expect(result.metadata.interactionId).toBe('ABC123');
  });

  it('builds clean dialogue text', () => {
    const result = parseTranscript(SAMPLE_TRANSCRIPT);
    expect(result.cleanedText).toContain("Caller: Hello I'm calling about my claim");
    expect(result.cleanedText).toContain('John Smith: Good morning, how can I help?');
  });

  it('cleans encoding artifacts', () => {
    const dirty = `Direction\tinbound\nDate/Time\tP\tN\tT\n00:00\tExternal\tCaller\tSheâ€™s fine and wellâ€¦`;
    const result = parseTranscript(dirty);
    expect(result.cleanedText).toContain("She's fine and well...");
  });

  it('handles unknown direction gracefully', () => {
    const result = parseTranscript('Direction\tunknown_value\nDate/Time\tP\tN\tT\n');
    expect(result.metadata.direction).toBe('unknown');
  });

  it('preserves rawText', () => {
    const result = parseTranscript(SAMPLE_TRANSCRIPT);
    expect(result.rawText).toBe(SAMPLE_TRANSCRIPT);
  });

  // Real transcript file format uses "Key:\tValue" (with colon on key)
  it('parses direction from real transcript format with colon suffix', () => {
    const result = parseTranscript(REAL_FORMAT_TRANSCRIPT);
    expect(result.metadata.direction).toBe('inbound');
  });

  it('parses participants from real transcript format with colon suffix', () => {
    const result = parseTranscript(REAL_FORMAT_TRANSCRIPT);
    expect(result.metadata.internalParticipants).toContain('John Smith');
    expect(result.metadata.externalParticipants).toContain('Mrs Jane Doe');
  });

  it('parses duration from real transcript format with colon suffix', () => {
    const result = parseTranscript(REAL_FORMAT_TRANSCRIPT);
    expect(result.metadata.duration).toBe('00:04:22');
  });
});
