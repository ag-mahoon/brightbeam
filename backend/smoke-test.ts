/**
 * Smoke test — run with: npx tsx smoke-test.ts
 * Checks: (1) OpenRouter key + model, (2) full summarise endpoint.
 */
import 'dotenv/config';

const BACKEND = `http://localhost:${process.env.PORT ?? 3000}`;
const API_KEY = process.env.API_KEY ?? '';
const AUTH_HEADERS = API_KEY ? { 'x-api-key': API_KEY } : {};

const SAMPLE_TRANSCRIPT = `Direction\tInbound
Transcript Duration\t00:03:45
Internal Participant(s)\tSarah Jones
External Participant(s)\tMr John Smith
Interaction Id\tSMOKE-001
Transcript Start Time\t2024-06-09 10:00:00
Date/Time\tParticipant Type\tName\tText
10:00:00\tInternal\tSarah Jones\tGood morning Brightbeam Insurance, how can I help you today?
10:00:05\tExternal\tMr John Smith\tHi yes I'm calling about my car claim, reference number CLM-2024-999. I wanted to check if the repair has been approved.
10:00:15\tInternal\tSarah Jones\tOf course, let me pull that up for you. Can I take your full name and date of birth to verify your identity?
10:00:22\tExternal\tMr John Smith\tJohn Smith, 15th March 1980.
10:00:30\tInternal\tSarah Jones\tThank you Mr Smith. I can see your claim for vehicle damage has been approved. The repair centre will contact you within 2 working days to book your vehicle in.
10:00:45\tExternal\tMr John Smith\tThat's great news, thank you. Do I need to do anything else?
10:00:52\tInternal\tSarah Jones\tNo, you're all set. We'll send you a confirmation email as well. Is there anything else I can help with?
10:01:00\tExternal\tMr John Smith\tNo that's everything, thank you very much.
10:01:05\tInternal\tSarah Jones\tThank you for calling Brightbeam. Have a great day!`;

function pass(msg: string) { console.log(`  ✓ ${msg}`); }
function fail(msg: string) { console.error(`  ✗ ${msg}`); }

async function checkOpenRouter() {
  console.log('\n[1/2] Testing OpenRouter API directly...');
  const key = process.env.OPENROUTER_API_KEY;
  const model = process.env.LLM_MODEL ?? 'anthropic/claude-sonnet-4.5';

  if (!key) { fail('OPENROUTER_API_KEY is not set in .env'); process.exit(1); }
  pass(`Key found (${key.slice(0, 12)}...)`);
  pass(`Model: ${model}`);

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
      'HTTP-Referer': 'http://localhost:5173',
      'X-Title': 'Brightbeam Smoke Test',
    },
    body: JSON.stringify({
      model,
      max_tokens: 50,
      messages: [{ role: 'user', content: 'Reply with exactly: SMOKE_OK' }],
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    fail(`OpenRouter returned ${res.status}: ${body}`);
    process.exit(1);
  }

  const data = await res.json() as { choices: { message: { content: string } }[] };
  const reply = data.choices[0]?.message?.content ?? '';
  pass(`OpenRouter replied: "${reply.trim()}"`);
}

async function checkBackend() {
  console.log('\n[2/2] Testing /api/summarise endpoint...');

  // Health check first
  let res = await fetch(`${BACKEND}/health`).catch(() => null);
  if (!res?.ok) {
    fail(`Backend not reachable at ${BACKEND}. Is it running? (npm run dev)`);
    process.exit(1);
  }
  pass('Backend is up');

  // Full summarise call
  console.log('  → Calling /api/summarise (this may take ~10s for the LLM)...');
  res = await fetch(`${BACKEND}/api/summarise`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...AUTH_HEADERS },
    body: JSON.stringify({ transcript: SAMPLE_TRANSCRIPT }),
  });

  if (!res.ok) {
    const body = await res.text();
    fail(`/api/summarise returned ${res.status}: ${body}`);
    process.exit(1);
  }

  const data = await res.json() as {
    summary: { summary: string; sentiment: string; topics: string[]; caller_type: string; char_count: number };
    validation: { valid: boolean; char_count: number; issues: string[] };
  };

  const s = data.summary;
  pass(`Summary generated (${s.char_count} chars)`);
  pass(`Sentiment: ${s.sentiment}`);
  pass(`Caller type: ${s.caller_type}`);
  pass(`Topics: ${s.topics.join(', ')}`);
  pass(`Validation passed: ${data.validation.valid}`);
  if (!data.validation.valid) {
    console.warn('  ⚠ Validation issues:', data.validation.issues);
  }

  console.log('\n--- Summary preview ---');
  console.log(s.summary.slice(0, 400) + (s.summary.length > 400 ? '\n...' : ''));
  console.log('-----------------------');
}

(async () => {
  console.log('Brightbeam smoke test');
  console.log('=====================');
  try {
    await checkOpenRouter();
    await checkBackend();
    console.log('\nAll checks passed.\n');
  } catch (err) {
    fail(`Unexpected error: ${(err as Error).message}`);
    process.exit(1);
  }
})();
