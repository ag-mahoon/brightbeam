import type { Example, TranscriptMetadata } from '../models/types';

const FORMAT_SPEC = `
## Required Output Format

Caller: [Name if known], [relationship to claim], [direction]

Subject:
[One-line description of what the call was about]

Executive Summary:
[Opening paragraph explaining what happened and why]
- [Key detail or fact]
- [Key detail or fact]
- [Additional details as needed]

Next Steps:
Brightbeam: [Action to be taken]
Other: [Action or "None"]

## Conditional Sections — ONLY include if that topic was explicitly discussed

Liability Summary:
[Only if liability was discussed]

Negotiation Summary:
[Only if negotiation occurred]

Vehicle Damage:
Vehicle Status: [Status]
Towage: [Details or "None"]
Car hire: [Details or "None"]

Injury:
Treatment: [Details]

Property:
[Details of property damage discussion]
`.trim();

const QUALITY_RULES = `
## Rules
- Total summary MUST be ≤ 1,500 characters (hard limit)
- Caller line format: "[Name], [relationship to claim], [direction]" — include the caller's company name if they are a solicitor or insurance rep (e.g. "Jane Lee, solicitor at ABC Law, inbound")
- If the caller is NOT the policyholder (e.g. a parent, spouse, solicitor calling on their behalf), the caller line MUST name the actual caller and state their relationship — do NOT use the policyholder's name as the caller
- The five conditional sections — Liability Summary, Negotiation Summary, Vehicle Damage, Injury, Property — MUST be omitted entirely when not discussed; NEVER include them with "None" or "N/A"
- Extract exact facts verbatim: names, amounts, reference numbers, IBANs, dates, phone numbers, emails — one transcription error in a reference number invalidates the whole summary
- Do NOT invent or assume facts not stated in the transcript; if a confirmation was not explicitly made, do not state it was
- Do NOT include the same fact in two different sections
- The company handling the claim is always referred to as "Brightbeam"
`.trim();

const COMMON_PITFALLS = `
## Common mistakes — avoid these
- Labelling a solicitor or insurance rep as "customer" or "policyholder" — if they say "my client is Mr X", they are NOT the policyholder
- Missing that the caller is a family member: if someone says "my son sent the engineer report" or "I'm calling for my daughter", the CALLER is the family member, not the policyholder
- Stating the caller is the policyholder when they explicitly identify themselves as calling on someone else's behalf
- Including "Liability Summary: None", "Negotiation Summary: None", "Injury: None", or "Property: None" — if the topic wasn't discussed, omit the section entirely
- Including Vehicle Damage, Injury, or Property sections when those subjects were not discussed in the call
- Hallucinating confirmations that were not made: e.g. "customer confirmed IBAN", "waiver confirmed" — only state what was explicitly confirmed in the transcript
- Wrong reference numbers, misspelled names, or incorrect amounts — copy these verbatim from the transcript
- Omitting critical contact details (IBAN, callback number, email) when they were provided
- Getting the caller's company name wrong, or confusing which company insures which party
- Misidentifying what was damaged — speech-to-text often garbles words (e.g. "shower" may have been said as "share", "dog" may mean a pet not a vehicle part)
- Writing the same fact twice across different sections (e.g. reference number in Executive Summary and again in Liability Summary)
`.trim();

function renderExample(ex: Example, index: number): string {
  const qualityLabel =
    ex.quality === 'good'
      ? 'GOOD EXAMPLE'
      : ex.quality === 'okay'
      ? 'ACCEPTABLE (minor issues noted)'
      : 'BAD EXAMPLE — study the feedback';

  const feedbackBlock =
    ex.feedback && ex.quality !== 'good'
      ? `\nFEEDBACK (what was wrong):\n${ex.feedback}`
      : '';

  return `--- Example ${index + 1} [${qualityLabel}] ---
TRANSCRIPT:
${ex.transcript.slice(0, 3000)}

EXPECTED SUMMARY:
${ex.summary}${feedbackBlock}
--- End Example ${index + 1} ---`;
}

export function buildSystemPrompt(
  examples: Example[],
  metadata: TranscriptMetadata,
): string {
  const directionHint =
    metadata.direction !== 'unknown'
      ? `\nNote: This call direction is ${metadata.direction.toUpperCase()}.`
      : '';

  const examplesBlock =
    examples.length > 0
      ? `\n## Few-Shot Examples\nStudy these examples carefully before generating your summary.\n\n${examples.map(renderExample).join('\n\n')}`
      : '';

  return [
    'You are a call summary specialist for Brightbeam Insurance.',
    'Your job is to generate accurate, structured summaries of insurance call transcripts.',
    'These summaries are used by claims handlers, so they must be precise, professional, and concise.',
    directionHint,
    '',
    FORMAT_SPEC,
    '',
    QUALITY_RULES,
    '',
    COMMON_PITFALLS,
    examplesBlock,
  ]
    .filter((s) => s !== null)
    .join('\n');
}

export function buildRetryPrompt(previousSummary: string, charCount: number): string {
  return (
    `Your previous summary was ${charCount} characters, which exceeds the 1,500 character limit.\n` +
    `Please rewrite it to be more concise while keeping all critical facts.\n` +
    `Previous summary for reference:\n${previousSummary}`
  );
}
