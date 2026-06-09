import { describe, it, expect } from 'vitest';
import { validate, exceedsLimit } from '../../src/services/validator';

const VALID_SUMMARY = `Caller: Mrs Jane Doe, policyholder, inbound

Subject:
Caller enquiring about status of vehicle damage claim

Executive Summary:
Mrs Doe called to follow up on her vehicle damage claim filed last week.
- Reference: CLM-2024-001
- Vehicle: 2019 Ford Focus, sustained front-end damage
- Repair estimate: £2,400

Next Steps:
Brightbeam: Assign assessor to inspect vehicle within 3 days
Other: None`;

describe('validate', () => {
  it('passes a valid summary', () => {
    const result = validate(VALID_SUMMARY);
    expect(result.valid).toBe(true);
    expect(result.issues).toHaveLength(0);
  });

  it('returns char_count', () => {
    const result = validate(VALID_SUMMARY);
    expect(result.char_count).toBe(VALID_SUMMARY.length);
  });

  it('flags summary over 1500 chars', () => {
    const longSummary = VALID_SUMMARY + 'x'.repeat(1500 - VALID_SUMMARY.length + 1);
    const result = validate(longSummary);
    expect(result.valid).toBe(false);
    expect(result.issues.some((i) => i.includes('character limit'))).toBe(true);
  });

  it('flags missing required sections', () => {
    const missing = 'No required sections here.';
    const result = validate(missing);
    expect(result.valid).toBe(false);
    expect(result.issues.some((i) => i.includes('Caller:'))).toBe(true);
    expect(result.issues.some((i) => i.includes('Subject:'))).toBe(true);
  });

  it('flags empty conditional Liability section', () => {
    const withEmpty = VALID_SUMMARY + '\nLiability Summary: None';
    const result = validate(withEmpty);
    expect(result.valid).toBe(false);
    expect(result.issues.some((i) => i.includes('Liability Summary: None'))).toBe(true);
  });

  it('flags empty conditional Injury section', () => {
    const withEmpty = VALID_SUMMARY + '\nInjury: N/A';
    const result = validate(withEmpty);
    expect(result.valid).toBe(false);
  });
});

describe('exceedsLimit', () => {
  it('returns false for short summary', () => {
    expect(exceedsLimit('short')).toBe(false);
  });

  it('returns true for summary > 1500 chars', () => {
    expect(exceedsLimit('x'.repeat(1501))).toBe(true);
  });

  it('returns false for exactly 1500 chars', () => {
    expect(exceedsLimit('x'.repeat(1500))).toBe(false);
  });
});
