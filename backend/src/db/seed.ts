import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { initialiseSchema } from './schema';
import { insertExample } from '../repositories/examplesRepo';
import type { Quality } from '../models/types';

const EXAMPLES_DIR =
  process.env.EXAMPLES_DIR ??
  path.resolve(__dirname, '../../../bb-hiring-call-summary/examples');

interface ExampleFile {
  quality: Quality;
  index: number;
  transcript: string;
  summary: string;
  feedback: string | null;
}

function readFile(filePath: string): string | null {
  try {
    return fs.readFileSync(filePath, 'utf-8').trim();
  } catch {
    return null;
  }
}

function loadExamples(): ExampleFile[] {
  const qualityTiers: Quality[] = ['good', 'okay', 'bad'];
  const results: ExampleFile[] = [];

  for (const quality of qualityTiers) {
    let i = 1;
    while (true) {
      const transcriptPath = path.join(EXAMPLES_DIR, `${quality}-${i}-transcript.txt`);
      const summaryPath = path.join(EXAMPLES_DIR, `${quality}-${i}-summary.txt`);
      const feedbackPath = path.join(EXAMPLES_DIR, `${quality}-${i}-feedback.txt`);

      if (!fs.existsSync(transcriptPath)) break;

      const transcript = readFile(transcriptPath);
      const summary = readFile(summaryPath);
      if (!transcript || !summary) {
        console.warn(`Skipping ${quality}-${i}: missing transcript or summary`);
        i++;
        continue;
      }

      const feedback = readFile(feedbackPath);

      results.push({ quality, index: i, transcript, summary, feedback });
      i++;
    }
  }

  return results;
}

async function seed() {
  console.log('Initialising schema...');
  initialiseSchema();

  const examples = loadExamples();
  console.log(`Found ${examples.length} examples to seed from: ${EXAMPLES_DIR}`);

  let seeded = 0;
  for (const ex of examples) {
    try {
      await insertExample(ex.transcript, ex.summary, ex.quality, ex.feedback);
      console.log(`  ✓ ${ex.quality}-${ex.index}`);
      seeded++;
    } catch (err) {
      console.error(`  ✗ ${ex.quality}-${ex.index}: ${(err as Error).message}`);
    }
  }

  console.log(`\nSeeded ${seeded}/${examples.length} examples.`);
  process.exit(0);
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
