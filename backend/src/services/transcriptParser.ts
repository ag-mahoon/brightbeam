import type { ParsedTranscript, TranscriptMetadata, CallDirection } from '../models/types';

// Maps common speech-to-text encoding artifacts to clean characters
const ENCODING_FIXES: [RegExp, string][] = [
  [/â€¦/g, '...'],
  [/â€™/g, "'"],
  [/â€œ/g, '"'],
  [/â€/g, '"'],
  [/â€˜/g, "'"],
  [/â€"/g, '-'],
  [/â€"/g, '-'],
  [/Ã©/g, 'e'],
  [/Ã /g, 'a'],
];

function cleanText(raw: string): string {
  let text = raw;
  for (const [pattern, replacement] of ENCODING_FIXES) {
    text = text.replace(pattern, replacement);
  }
  return text;
}

function parseDirection(value: string): CallDirection {
  const lower = value.toLowerCase().trim();
  if (lower === 'inbound') return 'inbound';
  if (lower === 'outbound') return 'outbound';
  return 'unknown';
}

function parseParticipants(value: string): string[] {
  return value
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && p.toLowerCase() !== 'unavailable');
}

export function parseTranscript(raw: string): ParsedTranscript {
  const cleaned = cleanText(raw);
  const lines = cleaned.split('\n');

  const metadata: TranscriptMetadata = {
    direction: 'unknown',
    duration: null,
    internalParticipants: [],
    externalParticipants: [],
    interactionId: null,
    startTime: null,
  };

  // Parse the header section (lines before the dialogue table)
  let headerEnd = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (line.startsWith('Date/Time')) {
      headerEnd = i + 1;
      break;
    }

    const tabIdx = line.indexOf('\t');
    if (tabIdx === -1) continue;

    // Strip trailing colon — real transcripts use "Direction:\tInbound" format
    const key = line.substring(0, tabIdx).trim().toLowerCase().replace(/:$/, '');
    const value = line.substring(tabIdx + 1).trim();

    if (key === 'direction') metadata.direction = parseDirection(value);
    else if (key === 'transcript duration') metadata.duration = value;
    else if (key === 'internal participant(s)') metadata.internalParticipants = parseParticipants(value);
    else if (key === 'external participant(s)') metadata.externalParticipants = parseParticipants(value);
    else if (key === 'interaction id') metadata.interactionId = value;
    else if (key === 'transcript start time') metadata.startTime = value;
  }

  // Build clean dialogue text (strip timestamps and participant type columns)
  const dialogueLines: string[] = [];
  for (let i = headerEnd; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    const parts = line.split('\t');
    if (parts.length >= 4) {
      // Format: Time | ParticipantType | Name | Text
      const participantType = parts[1].trim();
      const name = parts[2].trim();
      const text = parts.slice(3).join(' ').trim();
      if (text) {
        const label = participantType === 'Internal' ? name || 'Agent' : 'Caller';
        dialogueLines.push(`${label}: ${text}`);
      }
    } else if (parts.length === 1 && line.length > 0) {
      // Continuation line with no tab structure
      dialogueLines.push(line);
    }
  }

  return {
    metadata,
    cleanedText: dialogueLines.join('\n'),
    rawText: raw,
  };
}
