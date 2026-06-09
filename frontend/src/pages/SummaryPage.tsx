import { useState, useEffect } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { getSummaryById, submitFeedback } from '../api/client';
import type { SummariseResponse, Quality } from '../types/summary';
import './SummaryPage.css';

const SENTIMENT_LABEL: Record<string, string> = {
  positive: '😊 Positive',
  neutral: '😐 Neutral',
  frustrated: '😤 Frustrated',
  negative: '😞 Negative',
};

const CALLER_LABEL: Record<string, string> = {
  policyholder: 'Policyholder',
  solicitor: 'Solicitor',
  third_party: 'Third Party',
  insurance_rep: 'Insurance Rep',
  family_member: 'Family Member',
  unknown: 'Unknown',
};

export default function SummaryPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const state = location.state as { result: SummariseResponse } | null;

  const [result, setResult] = useState<SummariseResponse | null>(state?.result ?? null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [feedbackQuality, setFeedbackQuality] = useState<Quality>('unreviewed');
  const [promote, setPromote] = useState(false);
  const [feedbackNote, setFeedbackNote] = useState('');
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  useEffect(() => {
    if (!result && id) {
      getSummaryById(id)
        .then(setResult)
        .catch(() => setLoadError('Summary not found.'));
    }
  }, [id, result]);

  if (loadError) {
    return (
      <div className="summary-page">
        <p className="no-result">{loadError} <a href="/">Generate one.</a></p>
      </div>
    );
  }

  if (!result) {
    return <div className="summary-page"><p className="no-result">Loading…</p></div>;
  }

  const { summary, validation } = result;
  const charPct = Math.min((summary.char_count / 1500) * 100, 100);
  const overLimit = summary.char_count > 1500;

  const handleFeedbackSubmit = async () => {
    if (feedbackQuality === 'unreviewed') return;
    setSubmittingFeedback(true);
    setFeedbackError(null);
    try {
      await submitFeedback(summary.id, feedbackQuality, promote, feedbackNote || undefined);
      setFeedbackSent(true);
    } catch (err) {
      setFeedbackError((err as Error).message);
    } finally {
      setSubmittingFeedback(false);
    }
  };

  return (
    <div className="summary-page">
      <div className="summary-header-row">
        <div>
          <h1>Summary</h1>
          <p className="summary-date">
            {new Date(summary.created_at).toLocaleString()}
          </p>
        </div>
        <button className="btn-secondary" onClick={() => navigate('/')}>
          ← New Summary
        </button>
      </div>

      {/* Metadata row */}
      <div className="meta-row">
        <span className={`badge badge-neutral`}>
          {CALLER_LABEL[summary.caller_type]}
          {summary.caller_name ? ` · ${summary.caller_name}` : ''}
        </span>
        <span className={`badge badge-neutral sent-${summary.sentiment}`}>
          {SENTIMENT_LABEL[summary.sentiment]}
        </span>
        <span className={`badge badge-neutral`}>
          {summary.call_direction === 'inbound' ? '↙ Inbound' : summary.call_direction === 'outbound' ? '↗ Outbound' : 'Direction unknown'}
        </span>
      </div>

      {/* Topics */}
      {summary.topics.length > 0 && (
        <div className="topics-row">
          {summary.topics.map((t) => (
            <span key={t} className="topic-tag">{t}</span>
          ))}
        </div>
      )}

      {/* Summary text */}
      <div className="card summary-card">
        <div className="summary-toolbar">
          <span className="summary-label">Summary</span>
          <div className="char-badge-wrap">
            <div className="char-bar-track">
              <div
                className={`char-bar-fill ${overLimit ? 'over' : charPct > 85 ? 'warn' : 'ok'}`}
                style={{ width: `${charPct}%` }}
              />
            </div>
            <span className={`char-count ${overLimit ? 'over' : charPct > 85 ? 'warn' : ''}`}>
              {summary.char_count.toLocaleString()} / 1,500 chars
            </span>
          </div>
        </div>
        <pre className="summary-text">{summary.summary}</pre>
      </div>

      {/* Validation issues */}
      {!validation.valid && (
        <div className="card validation-card">
          <strong>Validation issues</strong>
          <ul>
            {validation.issues.map((issue, i) => (
              <li key={i}>{issue}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Feedback */}
      <div className="card feedback-card">
        <h3>Feedback</h3>
        {feedbackSent ? (
          <p className="feedback-thanks">✓ Feedback recorded. Thank you!</p>
        ) : (
          <>
            <div className="quality-options">
              {(['good', 'okay', 'bad', 'needs_work'] as Quality[]).map((q) => (
                <button
                  key={q}
                  className={`quality-btn ${feedbackQuality === q ? 'selected' : ''} quality-${q}`}
                  onClick={() => setFeedbackQuality(q)}
                >
                  {q === 'good' ? '👍 Good' : q === 'okay' ? '✓ Okay' : q === 'needs_work' ? '⚠ Needs Work' : '👎 Bad'}
                </button>
              ))}
            </div>

            <textarea
              className="feedback-textarea"
              placeholder="Optional notes (what was wrong, what could be better)..."
              value={feedbackNote}
              onChange={(e) => setFeedbackNote(e.target.value)}
              rows={3}
            />

            <label className="promote-label">
              <input
                type="checkbox"
                checked={promote}
                onChange={(e) => setPromote(e.target.checked)}
              />
              <span>Add to training examples</span>
            </label>

            {feedbackError && <p className="feedback-error">{feedbackError}</p>}

            <button
              className="btn-primary"
              disabled={feedbackQuality === 'unreviewed' || submittingFeedback}
              onClick={handleFeedbackSubmit}
            >
              {submittingFeedback ? 'Saving…' : 'Submit Feedback'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
