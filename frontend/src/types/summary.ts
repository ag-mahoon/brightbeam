export type Sentiment = 'positive' | 'neutral' | 'frustrated' | 'negative';
export type CallerType =
  | 'policyholder'
  | 'solicitor'
  | 'third_party'
  | 'insurance_rep'
  | 'family_member'
  | 'unknown';
export type Quality = 'good' | 'okay' | 'bad' | 'needs_work' | 'unreviewed';
export type CallDirection = 'inbound' | 'outbound' | 'unknown';
export type Period = '7d' | '30d' | 'all';

export interface StoredSummary {
  id: string;
  summary: string;
  sentiment: Sentiment;
  topics: string[];
  caller_type: CallerType;
  caller_name: string | null;
  call_direction: CallDirection;
  char_count: number;
  quality: Quality;
  created_at: string;
}

export interface ValidationResult {
  valid: boolean;
  char_count: number;
  issues: string[];
}

export interface SummariseResponse {
  summary: StoredSummary;
  validation: ValidationResult;
}

export interface DashboardStats {
  total: number;
  within_limit: number;
  within_limit_pct: number;
  avg_chars: number;
  needs_review: number;
  sentiment_breakdown: Record<string, number>;
  caller_type_breakdown: Record<string, number>;
  direction_breakdown: Record<string, number>;
  topic_distribution: { topic: string; count: number }[];
  volume_by_day: { date: string; count: number }[];
}

export interface SemanticSearchResult {
  id: string;
  summary: string;
  caller_type: CallerType;
  sentiment: Sentiment;
  topics: string[];
  call_direction: CallDirection;
  created_at: string;
  similarity_score: number;
}
