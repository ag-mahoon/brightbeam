# Transcript Quality Gaps & Alternatives

Speech-to-text transcripts used as input may contain encoding artifacts, garbled words, fragmented sentences, unclear speaker attribution, and filler words. This document captures the current coverage, known gaps, and alternative solutions for each.

---

## Gap 1 — Encoding Artifacts

**Example:** `â€¦` appearing instead of `…`, `â€™` instead of `'`

**Current coverage:**
`transcriptParser.ts` has a hardcoded `ENCODING_FIXES` regex table with 9 known patterns applied to every transcript before it reaches the LLM.

**Gap:**
The list is fixed. New encoding variants appearing in production transcripts won't be caught until someone manually adds them.

**Alternative solutions:**
- **`chardet` + `iconv-lite`** — detect the file's actual encoding at upload time and convert it correctly. Most artifacts come from UTF-8 content being read as Latin-1 or Windows-1252. Fixing encoding detection upstream means the artifacts never appear in the first place.
- **`ftfy`** (Python) or a JS port — a library built specifically for fixing text that has been through too many encodings. More comprehensive than any manual regex list.
- Both alternatives address the root cause rather than patching known symptoms.

---

## Gap 2 — Garbled or Incomplete Words

**Example:** STT outputs "shower" when the caller said "share", or mangles an IBAN or reference number.

**Current coverage:**
`COMMON_PITFALLS` in `promptBuilder.ts` instructs the LLM to watch for garbled domain terms. This is guidance only — no code-level pre-processing.

**Gap:**
Entirely reliant on the LLM to catch and correct garbled words. No pre-processing or flagging of low-confidence terms.

**Alternative solutions:**
- **Upstream STT quality improvement** — if Brightbeam controls the STT pipeline, switching to Whisper or Deepgram gives significantly better accuracy, especially for domain-specific insurance terminology. Eliminates the problem before it reaches this tool.
- **Domain vocabulary glossary in the prompt** — add a list of insurance-specific terms the STT commonly garbles (IBAN, excess, indemnity, liability, etc.) so the LLM knows to look for phonetic variants.
- **Word-level confidence scores** — some STT systems output per-word confidence alongside the transcript. Low-confidence words could be flagged as `[unclear]` before the LLM call so it knows not to rely on them for critical facts like reference numbers.
- **Post-processing pass** — a second lightweight LLM call specifically tasked with correcting domain terminology before the main summarisation call. Adds latency but improves accuracy on critical fields.

---

## Gap 3 — Fragmented Sentences and Multi-row Spans

**Example:** A single utterance split across two transcript rows because the STT inserted a line break mid-sentence.

**Current coverage:**
The parser processes each transcript line independently. The LLM handles fragmented text well in practice, and the few-shot examples include natural speech patterns.

**Gap:**
Sentences that span multiple rows are not detected or joined before being sent to the LLM.

**Alternative solutions:**
- **Continuation line detection** — if a dialogue line does not end with punctuation and the next line has no timestamp, treat them as the same utterance and concatenate. Simple heuristic, low risk.
- **Pass raw transcript to the LLM** — instead of the pre-cleaned `cleanedText`, send the raw tab-separated format directly. Claude can parse the structure natively. This sidesteps the parser for the LLM call while still using parsed metadata (direction, participants) for everything else. Currently used as a fallback but not the primary path.

---

## Gap 4 — Unclear Speaker Attribution (`Unavailable`)

**Example:** External participant listed as `Unavailable` in the transcript header, forcing the LLM to infer caller identity from conversation context alone (as seen in `bad-2-transcript.txt`).

**Current coverage:**
`transcriptParser.ts` maps the `External` participant type to `"Caller"` and `Internal` to the agent's name. If the name is `Unavailable`, the label becomes `"Caller"` with no name, and the LLM must infer identity from what was said.

**Gap:**
Caller identity is a guess when the transcript header has no name. Works in most cases but is fragile — the LLM can misidentify the caller type (as demonstrated by the `bad-2` solicitor vs policyholder issue).

**Alternative solutions:**
- **CRM / claims system enrichment** — the transcript contains a claim reference number. If the backend can look up that reference against a policy database, it can inject the policyholder name and relationship into the prompt before calling the LLM. This is the correct enterprise solution — identity should come from a system of record, not be inferred from conversation.
- **Participant hint in the prompt** — if the interaction metadata includes any caller detail (phone number, account ID) even without a name, pass it as context so the LLM can at least flag "identity unconfirmed" rather than guessing.
- **Validation warning** — if `caller_name` is null and `caller_type` is not `unknown`, surface a validation warning: "Caller identity could not be confirmed from the transcript."

---

## Gap 5 — Filler Words and False Starts

**Example:** `"yeah"`, `"sorry, sorry"`, `"I mean, uh"`, `"mmm"` passed through to the LLM verbatim.

**Current coverage:**
Filler words are sent to the LLM as-is. The prompt instructs the LLM to extract facts rather than transcribe speech, and the few-shot examples contain natural fillers so the model has learned to ignore them.

**Gap:**
Filler words consume tokens and add noise. The embedder truncates at 2048 characters — if a transcript is heavy with fillers, the useful content window is narrower than it should be, which degrades embedding quality for KNN example retrieval.

**Alternative solutions:**
- **Pre-filter short utterances** — strip turns that contain only filler words (`"yeah"`, `"okay"`, `"uh-huh"`, single characters under 3 chars). These turns carry no information and their removal reduces both token usage and embedding noise. Low risk.
- **Disfluency removal** — academic NLP has well-studied approaches to removing false starts and repetitions. Python libraries exist (`disfluency`); only worth implementing if token cost becomes a concern at scale.
- **Apply filler stripping to the embedding input only** — strip fillers from the text passed to `embed()` without changing what the LLM receives. This improves KNN retrieval quality without any risk of affecting summarisation.

---

## Highest-Leverage Recommendations

If Brightbeam **controls the STT pipeline**: switching STT vendor or model (Whisper, Deepgram) fixes Gaps 1, 2, and 5 simultaneously. Upstream quality improvement is more reliable than any amount of post-processing.

If the STT is a **third-party black box**: the two changes with the best return on investment are:
1. **`chardet` + `iconv-lite`** for Gap 1 — root-cause fix for encoding artifacts
2. **CRM enrichment** for Gap 4 — removes the identity-guessing problem entirely
