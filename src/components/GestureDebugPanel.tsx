import type {
  CameraStatus,
  GestureLifecycleState,
  GestureType,
  Handedness,
  TrackingStatus,
} from '../vision/visionTypes';

export interface GestureDebugSnapshot {
  handCount: number;
  gesture: GestureType;
  confidence: number;
  lifecycleState: GestureLifecycleState;
  perHand: Array<{
    handedness: Handedness;
    gesture: GestureType;
    confidence: number;
  }>;
  twoHandDistance: number | null;
  twoHandDelta: number | null;
}

interface GestureDebugPanelProps {
  visible: boolean;
  cameraStatus: CameraStatus;
  trackingStatus: TrackingStatus;
  snapshot: GestureDebugSnapshot;
}

function formatGestureLabel(gesture: GestureType): string {
  switch (gesture) {
    case 'open_palm':
      return 'Open Palm';
    case 'closed_fist':
      return 'Closed Fist';
    case 'pointing':
      return 'Index Pointing';
    case 'pinch':
      return 'Pinch';
    case 'two_hand':
      return 'Two-Hand';
    default:
      return 'None';
  }
}

export function GestureDebugPanel({
  visible,
  cameraStatus,
  trackingStatus,
  snapshot,
}: GestureDebugPanelProps) {
  if (!visible) {
    return null;
  }

  const confidencePct = Math.round(snapshot.confidence * 100);

  return (
    <aside
      className="gesture-debug-panel"
      aria-label="Gesture recognition debugger"
    >
      <div className="debug-panel-header">
        <span>GESTURE DEBUG</span>
        <span className="debug-pill">{snapshot.lifecycleState.toUpperCase()}</span>
      </div>

      <div className="debug-grid">
        <span className="debug-key">Camera</span>
        <span className="debug-val">{cameraStatus}</span>

        <span className="debug-key">Tracking</span>
        <span className="debug-val">{trackingStatus}</span>

        <span className="debug-key">Hands</span>
        <span className="debug-val">{snapshot.handCount}</span>

        <span className="debug-key">Gesture</span>
        <span className="debug-val debug-val-strong">
          {formatGestureLabel(snapshot.gesture)}
        </span>

        <span className="debug-key">Confidence</span>
        <span className="debug-val">{confidencePct}%</span>
      </div>

      <div className="debug-confidence-bar" aria-hidden="true">
        <div
          className="debug-confidence-fill"
          style={{ width: `${confidencePct}%` }}
        />
      </div>

      {snapshot.perHand.length > 0 ? (
        <div className="debug-hands-list">
          {snapshot.perHand.map((hand, idx) => (
            <div key={idx} className="debug-hand-row">
              <span>
                H{idx + 1} ({hand.handedness})
              </span>
              <span>
                {formatGestureLabel(hand.gesture)} · {Math.round(hand.confidence * 100)}%
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {snapshot.twoHandDistance !== null ? (
        <div className="debug-hand-row debug-two-hand">
          <span>2-Hand Dist</span>
          <span>
            {snapshot.twoHandDistance.toFixed(3)} (Δ{' '}
            {(snapshot.twoHandDelta ?? 0) >= 0 ? '+' : ''}
            {(snapshot.twoHandDelta ?? 0).toFixed(3)})
          </span>
        </div>
      ) : null}
    </aside>
  );
}
