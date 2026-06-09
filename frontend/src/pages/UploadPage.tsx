import { useState, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { summariseFile, summariseText } from '../api/client';
import './UploadPage.css';

type InputMode = 'file' | 'text';

export default function UploadPage() {
  const [mode, setMode] = useState<InputMode>('file');
  const [dragOver, setDragOver] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  const acceptFile = useCallback((f: File | undefined) => {
    if (!f) return;
    if (!f.name.toLowerCase().endsWith('.txt')) {
      setError('Only .txt files are supported.');
      return;
    }
    setError(null);
    setFile(f);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    acceptFile(e.dataTransfer.files[0]);
  }, [acceptFile]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(true);
  }, []);

  const handleSubmit = async () => {
    setError(null);
    setLoading(true);
    try {
      if (mode === 'file') {
        if (!file) { setError('Please select a .txt file.'); setLoading(false); return; }
        const result = await summariseFile(file);
        navigate(`/summary/${result.summary.id}`, { state: { result } });
      } else {
        if (text.trim().length < 20) { setError('Transcript is too short.'); setLoading(false); return; }
        const result = await summariseText(text);
        navigate(`/summary/${result.summary.id}`, { state: { result } });
      }
    } catch (err) {
      setError((err as Error).message ?? 'Summarisation failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="upload-page">
      <div className="upload-header">
        <h1>Call Summary Tool</h1>
        <p className="subtitle">Upload a call transcript to generate an AI-powered summary.</p>
      </div>

      <div className="card upload-card">
        <div className="mode-tabs">
          <button
            className={mode === 'file' ? 'tab active' : 'tab'}
            onClick={() => setMode('file')}
          >
            Upload file
          </button>
          <button
            className={mode === 'text' ? 'tab active' : 'tab'}
            onClick={() => setMode('text')}
          >
            Paste text
          </button>
        </div>

        {mode === 'file' ? (
          <div
            className={`drop-zone ${dragOver ? 'drag-over' : ''} ${file ? 'has-file' : ''}`}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={() => setDragOver(false)}
            onClick={() => fileInputRef.current?.click()}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.text"
              style={{ display: 'none' }}
              onChange={(e) => acceptFile(e.target.files?.[0])}
            />
            {file ? (
              <div className="file-info">
                <span className="file-icon">📄</span>
                <strong>{file.name}</strong>
                <span className="file-size">{(file.size / 1024).toFixed(1)} KB</span>
                <button
                  className="btn-secondary remove-file"
                  onClick={(e) => { e.stopPropagation(); setFile(null); }}
                >
                  Remove
                </button>
              </div>
            ) : (
              <div className="drop-prompt">
                <span className="drop-icon">⬆</span>
                <p>Drag &amp; drop a .txt transcript here</p>
                <span className="drop-hint">or click to browse</span>
              </div>
            )}
          </div>
        ) : (
          <textarea
            className="transcript-textarea"
            placeholder="Paste your call transcript here..."
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={18}
          />
        )}

        {error && <div className="error-banner">{error}</div>}

        <div className="upload-actions">
          <button
            className="btn-primary submit-btn"
            onClick={handleSubmit}
            disabled={loading || (mode === 'file' ? !file : text.trim().length < 20)}
          >
            {loading ? (
              <span className="loading-row"><span className="spinner" /> Summarising…</span>
            ) : (
              'Generate Summary'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
