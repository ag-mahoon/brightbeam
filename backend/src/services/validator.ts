import type { ValidationResult } from '../models/types';

const CHAR_LIMIT = 1500;

const REQUIRED_SECTIONS = ['Caller:', 'Subject:', 'Executive Summary:', 'Next Steps:'];

// Conditional sections that must NOT appear with a "None" value when the topic wasn't discussed
const CONDITIONAL_SECTION_PATTERNS = [
  /^Liability Summary:\s*(None|N\/A)\s*$/im,
  /^Negotiation Summary:\s*(None|N\/A)\s*$/im,
  /^Injury:\s*(None|N\/A)\s*$/im,
  /^Property:\s*(None|N\/A)\s*$/im,
];

export function validate(summary: string): ValidationResult {
  const issues: string[] = [];
  const char_count = summary.length;

  if (char_count > CHAR_LIMIT) {
    issues.push(`Summary exceeds character limit: ${char_count}/${CHAR_LIMIT} chars`);
  }

  for (const section of REQUIRED_SECTIONS) {
    if (!summary.includes(section)) {
      issues.push(`Missing required section: "${section}"`);
    }
  }

  for (const pattern of CONDITIONAL_SECTION_PATTERNS) {
    if (pattern.test(summary)) {
      const match = summary.match(pattern);
      issues.push(`Irrelevant empty section included: "${match?.[0].trim()}"`);
    }
  }

  return {
    valid: issues.length === 0,
    char_count,
    issues,
  };
}

export function exceedsLimit(summary: string): boolean {
  return summary.length > CHAR_LIMIT;
}
