/**
 * Quality smoke test — run with: npx tsx smoke-test-quality.ts
 * Uses the supplied bad examples to verify the LLM avoids known production issues.
 */
import 'dotenv/config';
import fs from 'fs';
import path from 'path';

const BACKEND = `http://localhost:${process.env.PORT ?? 3000}`;
const EXAMPLES = path.resolve(__dirname, '../bb-hiring-call-summary/examples');
const API_KEY = process.env.API_KEY ?? '';
const AUTH_HEADERS: Record<string, string> = API_KEY ? { 'x-api-key': API_KEY } : {};

type Result = { summary: string; caller_type: string; sentiment: string; topics: string[] };

let passed = 0;
let failed = 0;

function check(label: string, condition: boolean, detail?: string) {
  if (condition) {
    console.log(`  ✓ ${label}`);
    passed++;
  } else {
    console.error(`  ✗ ${label}${detail ? ` — ${detail}` : ''}`);
    failed++;
  }
}

async function summarise(transcript: string): Promise<{ summary: Result; validation: { valid: boolean; issues: string[] } }> {
  const res = await fetch(`${BACKEND}/api/summarise`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...AUTH_HEADERS },
    body: JSON.stringify({ transcript }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`HTTP ${res.status}: ${body}`);
  }
  return res.json() as Promise<{ summary: Result; validation: { valid: boolean; issues: string[] } }>;
}

function read(file: string): string {
  return fs.readFileSync(path.join(EXAMPLES, file), 'utf-8');
}

// ──────────────────────────────────────────────────────────────────────────────
// TEST 1: bad-2 — hallucinated sections
// The transcript is a vehicle repair estimate dispute.
// Topics discussed: repair cost estimate, garage pricing discrepancy.
// NOT discussed: liability, negotiation, injury, property.
// Known issue: original bad summary included all those empty sections.
// ──────────────────────────────────────────────────────────────────────────────
async function testBad2() {
  console.log('\n[TEST 1] bad-2: Hallucinated conditional sections');
  console.log('  Known issue: summary included Liability/Negotiation/Injury/Property sections that were never discussed.');
  console.log('  → Calling /api/summarise...');

  const transcript = read('bad-2-transcript.txt');
  const { summary: s, validation } = await summarise(transcript);

  const text = s.summary;

  // Must have the four required sections
  check('Has Caller: section', text.includes('Caller:'));
  check('Has Subject: section', text.includes('Subject:'));
  check('Has Executive Summary: section', text.includes('Executive Summary:'));
  check('Has Next Steps: section', text.includes('Next Steps:'));

  // Must NOT have conditional sections that weren't discussed
  check('No "Liability Summary:" section', !text.includes('Liability Summary:'),
    text.includes('Liability Summary:') ? 'hallucinated section present' : undefined);
  check('No "Negotiation Summary:" section', !text.includes('Negotiation Summary:'),
    text.includes('Negotiation Summary:') ? 'hallucinated section present' : undefined);
  check('No "Injury:" section', !text.includes('Injury:'),
    text.includes('Injury:') ? 'hallucinated section present' : undefined);
  check('No "Property:" section', !text.includes('Property:'),
    text.includes('Property:') ? 'hallucinated section present' : undefined);
  check('No "Loss of Earnings:" section', !text.toLowerCase().includes('loss of earnings'),
    'hallucinated section present');

  // Caller type — caller is the policyholder (or unknown since name is anonymised)
  check('Caller type is policyholder or unknown (not solicitor/third_party)',
    s.caller_type === 'policyholder' || s.caller_type === 'unknown');

  check('Validation passed', validation.valid,
    validation.issues.join('; '));
  check('Under 1500 chars', text.length <= 1500,
    `${text.length} chars`);

  console.log(`\n  Summary (${text.length} chars):\n${text.split('\n').map(l => '    ' + l).join('\n')}`);
}

// ──────────────────────────────────────────────────────────────────────────────
// TEST 2: bad-3 — wrong caller identification
// The caller is the FATHER of the policyholder, not the policyholder themselves.
// The caller says "My son sent an engineer's report in."
// Known issues: mislabelled as policyholder, missing caller name, wrong reference/email.
// ──────────────────────────────────────────────────────────────────────────────
async function testBad3() {
  console.log('\n[TEST 2] bad-3: Wrong caller identification (father vs policyholder)');
  console.log('  Known issue: caller labelled as "customer/policyholder" when they are the father calling on son\'s behalf.');
  console.log('  → Calling /api/summarise...');

  const transcript = read('bad-3-transcript.txt');
  const { summary: s, validation } = await summarise(transcript);

  const text = s.summary;
  const callerLine = text.split('\n').find(l => l.startsWith('Caller:')) ?? '';

  // Caller must be identified as family_member — "my son" clearly signals this
  check('Caller type is family_member (not policyholder)',
    s.caller_type === 'family_member',
    `got: ${s.caller_type}`);

  // The Caller line should not simply say "policyholder" without qualification
  check('Caller line does not incorrectly identify caller as policyholder',
    !callerLine.toLowerCase().includes(', policyholder,') && !callerLine.toLowerCase().includes(', policyholder '),
    `Caller line: "${callerLine}"`);

  // Should acknowledge the relationship (father / family member / parent)
  const mentionsFamilyRelation = /father|parent|family|son's|on behalf/i.test(callerLine) ||
    /father|parent|family|son's|on behalf/i.test(text.slice(0, 300));
  check('Summary mentions family relationship', mentionsFamilyRelation,
    'Expected "father", "family member", or "on behalf" to appear');

  // The engineer report was the key subject
  check('Engineer report mentioned', text.toLowerCase().includes('engineer'),
    'Key call subject missing');

  check('Validation passed', validation.valid,
    validation.issues.join('; '));
  check('Under 1500 chars', text.length <= 1500,
    `${text.length} chars`);

  console.log(`\n  Caller type returned: ${s.caller_type}`);
  console.log(`  Caller line: "${callerLine}"`);
  console.log(`\n  Summary (${text.length} chars):\n${text.split('\n').map(l => '    ' + l).join('\n')}`);
}

// ──────────────────────────────────────────────────────────────────────────────
// TEST 3: Construct a synthetic transcript that triggers several pitfalls at once
// - Caller is a solicitor (tests wrong-caller-type pitfall)
// - Liability IS discussed (tests that Liability section IS included when relevant)
// - Negotiation is NOT discussed (tests that Negotiation section is NOT included)
// - Caller confirms IBAN verbatim (tests that it's extracted, not omitted)
// ──────────────────────────────────────────────────────────────────────────────
async function testSyntheticSolicitor() {
  console.log('\n[TEST 3] Synthetic: solicitor calling, IBAN provided, liability discussed, no negotiation');
  console.log('  → Calling /api/summarise...');

  const transcript = `Interaction Type:\tCall
Direction:\tInbound
Transcript Duration:\t00:06:30
Internal Participant(s):\tAgent Sarah
External Participant(s):\tMark Lewis
Date/Time\tParticipant Type\tParticipant\tText
00:01\tInternal\tAgent Sarah\tGood morning Brightbeam Insurance, how can I help?
00:05\tExternal\tMark Lewis\tHi yes this is Mark Lewis calling from Henderson & Co Solicitors. I'm calling on behalf of my client Mrs Patricia Walsh regarding claim reference BI-2024-55123.
00:18\tInternal\tAgent Sarah\tOf course, can you confirm Mrs Walsh's date of birth for me?
00:22\tExternal\tMark Lewis\t12th of April 1972.
00:25\tInternal\tAgent Sarah\tThank you. How can I help today?
00:28\tExternal\tMark Lewis\tMy client is disputing liability on this claim. The accident occurred on the 3rd of March 2024. We believe your insured was wholly at fault and we'll be seeking full costs.
00:40\tInternal\tAgent Sarah\tI understand. I'll note that on the file. Can you provide bank details for any future payment?
00:47\tExternal\tMark Lewis\tYes, the IBAN is IE29 AIBK 9311 5212 3456 78.
00:54\tInternal\tAgent Sarah\tThank you, I have that noted. We'll review the liability position and come back to you within 5 working days.
01:02\tExternal\tMark Lewis\tPerfect. My direct email is m.lewis@hendersonco.ie if you need anything else.
01:08\tInternal\tAgent Sarah\tThank you Mr Lewis, I'll get that reviewed and we'll be in touch.
01:12\tExternal\tMark Lewis\tThank you, goodbye.`;

  const { summary: s, validation } = await summarise(transcript);
  const text = s.summary;
  const callerLine = text.split('\n').find(l => l.startsWith('Caller:')) ?? '';

  // Caller must be solicitor, not policyholder
  check('Caller type is solicitor', s.caller_type === 'solicitor',
    `got: ${s.caller_type}`);
  check('Caller line does not say "policyholder"',
    !callerLine.toLowerCase().includes('policyholder'),
    `Caller line: "${callerLine}"`);
  check('Caller name extracted (Mark Lewis)',
    s.caller_name !== null && s.caller_name !== '',
    `caller_name: ${s.caller_name}`);
  check('Caller line mentions law firm / solicitor',
    /henderson|solicitor|law/i.test(callerLine),
    `Caller line: "${callerLine}"`);

  // Liability WAS discussed — section should be present
  check('Liability Summary section present (was discussed)',
    text.includes('Liability Summary:'),
    'Section missing even though liability was discussed');

  // Negotiation was NOT discussed — must not appear
  check('No Negotiation Summary section (was NOT discussed)',
    !text.includes('Negotiation Summary:'),
    'Hallucinated section');

  // IBAN must be extracted verbatim
  check('IBAN extracted verbatim',
    text.includes('IE29 AIBK 9311 5212 3456 78') || text.replace(/\s/g, '').includes('IE29AIBK93115212345678'),
    'IBAN missing or wrong');

  // Claim reference must appear
  check('Claim reference extracted (BI-2024-55123)',
    text.includes('BI-2024-55123'),
    'Reference number missing or wrong');

  check('Validation passed', validation.valid,
    validation.issues.join('; '));
  check('Under 1500 chars', text.length <= 1500,
    `${text.length} chars`);

  console.log(`\n  Caller type returned: ${s.caller_type}`);
  console.log(`  Caller line: "${callerLine}"`);
  console.log(`\n  Summary (${text.length} chars):\n${text.split('\n').map(l => '    ' + l).join('\n')}`);
}

// ──────────────────────────────────────────────────────────────────────────────
(async () => {
  console.log('Brightbeam quality smoke tests');
  console.log('================================');

  const hc = await fetch(`${BACKEND}/health`).catch(() => null);
  if (!hc?.ok) {
    console.error(`Backend not reachable at ${BACKEND}. Run: npm run dev`);
    process.exit(1);
  }

  try {
    await testBad2();
    await testBad3();
    await testSyntheticSolicitor();
  } catch (err) {
    console.error('\nFatal error:', (err as Error).message);
    process.exit(1);
  }

  console.log(`\n================================`);
  console.log(`Results: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    console.error('Some checks failed — review LLM output and prompt above.');
    process.exit(1);
  } else {
    console.log('All quality checks passed.');
  }
})();
