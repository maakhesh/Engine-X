import type { ViewerState } from '../types/engine';

interface StatusOverlayProps {
  state: ViewerState;
  modelPath: string;
  onRetry: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function StatusOverlay({ state, modelPath, onRetry }: StatusOverlayProps) {
  const fileName = modelPath.split('/').pop() ?? 'model.glb';
  if (state.status === 'loading') {
    const percent = state.progress?.percent ?? null;
    const loadedBytes = state.progress?.loadedBytes ?? 0;
    const totalBytes = state.progress?.totalBytes ?? 0;

    return (
      <div className="status-overlay" role="status" aria-live="polite">
        <div className="status-card">
          <div className="spinner" aria-hidden="true" />
          <h2 className="status-title">Loading engine model</h2>
          <p className="status-description">
            {percent !== null
              ? `${percent}% (${formatBytes(loadedBytes)} / ${formatBytes(totalBytes)})`
              : loadedBytes > 0
                ? `Loaded ${formatBytes(loadedBytes)}…`
                : `Reading ${fileName}…`}
          </p>
          <div className="progress-track" aria-hidden="true">
            <div
              className={
                percent !== null
                  ? 'progress-fill'
                  : 'progress-fill progress-fill-indeterminate'
              }
              style={percent !== null ? { width: `${percent}%` } : undefined}
            />
          </div>
        </div>
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="status-overlay" role="alert">
        <div className="status-card status-card-error">
          <div className="error-badge">Model Unavailable</div>
          <h2 className="status-title">
            {state.errorMessage ?? 'Unable to load 3D engine model.'}
          </h2>
          {state.errorDetail ? (
            <p className="status-description">{state.errorDetail}</p>
          ) : null}
          <code className="model-path">{modelPath}</code>
          <button type="button" className="retry-button" onClick={onRetry}>
            Retry Load
          </button>
        </div>
      </div>
    );
  }

  return null;
}
