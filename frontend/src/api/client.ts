import type {
  SummariseResponse,
  DashboardStats,
  SemanticSearchResult,
  Period,
  Quality,
} from '../types/summary';

// In development this is set to http://localhost:3000 in .env so the browser
// calls the backend directly, bypassing the Vite proxy entirely.
// In a production same-origin deployment, leave the variable unset (empty string).
const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';
const API_KEY = (import.meta.env.VITE_API_KEY as string | undefined) ?? '';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (API_KEY) headers.set('x-api-key', API_KEY);
  const res = await fetch(BASE + path, { ...init, headers });
  if (!res.ok) {
    const body = await res.text();
    let message = `HTTP ${res.status}`;
    try {
      message = JSON.parse(body).error ?? message;
    } catch {
      message = body || message;
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export async function summariseFile(file: File): Promise<SummariseResponse> {
  const transcript = await file.text();
  return summariseText(transcript);
}

export async function summariseText(transcript: string): Promise<SummariseResponse> {
  return request<SummariseResponse>('/api/summarise', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ transcript }),
  });
}

export async function getDashboardStats(period: Period): Promise<DashboardStats> {
  return request<DashboardStats>(`/api/reports/stats?period=${period}`);
}

export async function semanticSearch(
  query: string,
  limit = 10,
): Promise<{ results: SemanticSearchResult[] }> {
  return request<{ results: SemanticSearchResult[] }>('/api/reports/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, limit }),
  });
}

export async function getSummaryById(id: string): Promise<SummariseResponse> {
  const summary = await request<import('../types/summary').StoredSummary>('/api/summaries/' + id);
  return { summary, validation: { valid: true, char_count: summary.char_count, issues: [] } };
}

export async function submitFeedback(
  id: string,
  quality: Quality,
  promote_to_example: boolean,
  feedback?: string,
): Promise<void> {
  await request('/api/summaries/' + id + '/feedback', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ quality, promote_to_example, feedback }),
  });
}
