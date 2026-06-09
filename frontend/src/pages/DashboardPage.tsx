import { useState, useEffect, useCallback } from 'react';
import { getDashboardStats, semanticSearch } from '../api/client';
import type { DashboardStats, SemanticSearchResult, Period } from '../types/summary';
import './DashboardPage.css';

const PERIODS: { value: Period; label: string }[] = [
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: 'all', label: 'All time' },
];

function StatCard({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="stat-card">
      <span className="stat-value">{value}</span>
      <span className="stat-label">{label}</span>
      {sub && <span className="stat-sub">{sub}</span>}
    </div>
  );
}

function BarChart({ data, total }: { data: Record<string, number>; total: number }) {
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  return (
    <div className="bar-chart">
      {entries.map(([key, count]) => {
        const pct = total > 0 ? (count / total) * 100 : 0;
        return (
          <div key={key} className="bar-row">
            <span className="bar-key">{key.replace(/_/g, ' ')}</span>
            <div className="bar-track">
              <div className="bar-fill" style={{ width: `${pct}%` }} />
            </div>
            <span className="bar-count">{count}</span>
          </div>
        );
      })}
    </div>
  );
}

const SENTIMENT_CLASS: Record<string, string> = {
  positive: 'sent-positive',
  neutral: 'sent-neutral',
  frustrated: 'sent-frustrated',
  negative: 'sent-negative',
};

export default function DashboardPage() {
  const [period, setPeriod] = useState<Period>('30d');
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SemanticSearchResult[] | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const fetchStats = useCallback(async () => {
    setStatsLoading(true);
    setStatsError(null);
    try {
      setStats(await getDashboardStats(period));
    } catch (err) {
      setStatsError((err as Error).message);
    } finally {
      setStatsLoading(false);
    }
  }, [period]);

  useEffect(() => { fetchStats(); }, [fetchStats]);

  const handleSearch = async () => {
    if (!searchQuery.trim()) return;
    setSearchLoading(true);
    setSearchError(null);
    try {
      const { results } = await semanticSearch(searchQuery.trim(), 10);
      setSearchResults(results);
    } catch (err) {
      setSearchError((err as Error).message);
    } finally {
      setSearchLoading(false);
    }
  };

  return (
    <div className="dashboard-page">
      <div className="dashboard-header-row">
        <h1>Dashboard</h1>
        <div className="period-tabs">
          {PERIODS.map((p) => (
            <button
              key={p.value}
              className={`tab ${period === p.value ? 'active' : ''}`}
              onClick={() => setPeriod(p.value)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {statsError && <div className="error-banner">{statsError}</div>}

      {statsLoading ? (
        <div className="loading-state">Loading stats…</div>
      ) : stats ? (
        <>
          {/* KPI row */}
          <div className="stats-grid">
            <StatCard label="Total calls" value={stats.total} />
            <StatCard
              label="Within limit"
              value={`${stats.within_limit_pct}%`}
              sub={`${stats.within_limit} / ${stats.total}`}
            />
            <StatCard label="Avg length" value={`${stats.avg_chars} chars`} />
            <StatCard label="Needs review" value={stats.needs_review} />
          </div>

          <div className="charts-grid">
            {/* Sentiment breakdown */}
            <div className="card chart-card">
              <h3>Sentiment</h3>
              <BarChart data={stats.sentiment_breakdown} total={stats.total} />
            </div>

            {/* Caller type breakdown */}
            <div className="card chart-card">
              <h3>Caller Type</h3>
              <BarChart data={stats.caller_type_breakdown} total={stats.total} />
            </div>

            {/* Direction breakdown */}
            <div className="card chart-card">
              <h3>Call Direction</h3>
              <BarChart data={stats.direction_breakdown} total={stats.total} />
            </div>

            {/* Topics */}
            {stats.topic_distribution.length > 0 && (
              <div className="card chart-card">
                <h3>Top Topics</h3>
                <div className="topics-list">
                  {stats.topic_distribution.slice(0, 10).map(({ topic, count }) => (
                    <div key={topic} className="topic-row">
                      <span className="topic-name">{topic}</span>
                      <span className="topic-count">{count}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Volume trend */}
          {stats.volume_by_day.length > 1 && (
            <div className="card volume-card">
              <h3>Volume by Day</h3>
              <div className="volume-bars">
                {stats.volume_by_day.map(({ date, count }) => {
                  const maxCount = Math.max(...stats.volume_by_day.map((d) => d.count));
                  const heightPct = maxCount > 0 ? (count / maxCount) * 100 : 0;
                  return (
                    <div key={date} className="vol-col">
                      <span className="vol-count">{count}</span>
                      <div className="vol-bar-wrap">
                        <div className="vol-bar" style={{ height: `${heightPct}%` }} />
                      </div>
                      <span className="vol-date">{date.slice(5)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      ) : null}

      {/* Semantic search */}
      <div className="card search-card">
        <h3>Semantic Search</h3>
        <p className="search-hint">Search for calls by meaning, topic, or description.</p>
        <div className="search-row">
          <input
            className="search-input"
            type="text"
            placeholder="e.g. injury claim with disputed liability"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
          />
          <button
            className="btn-primary"
            onClick={handleSearch}
            disabled={searchLoading || !searchQuery.trim()}
          >
            {searchLoading ? 'Searching…' : 'Search'}
          </button>
        </div>

        {searchError && <div className="error-banner" style={{ marginTop: 12 }}>{searchError}</div>}

        {searchResults !== null && (
          <div className="search-results">
            {searchResults.length === 0 ? (
              <p className="no-results">No results found.</p>
            ) : (
              searchResults.map((r) => (
                <div key={r.id} className="search-result-row">
                  <div className="result-meta">
                    <span className={`result-sentiment ${SENTIMENT_CLASS[r.sentiment]}`}>
                      {r.sentiment}
                    </span>
                    <span className="result-type">{r.caller_type.replace(/_/g, ' ')}</span>
                    <span className="result-dir">{r.call_direction}</span>
                    <span className="result-date">{new Date(r.created_at).toLocaleDateString()}</span>
                    <span className="result-score">
                      {(r.similarity_score * 100).toFixed(0)}% match
                    </span>
                  </div>
                  <pre className="result-summary">{r.summary.slice(0, 300)}{r.summary.length > 300 ? '…' : ''}</pre>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
