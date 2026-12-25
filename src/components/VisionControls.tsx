import type { CameraStatus, TrackingStatus } from '../vision/visionTypes';

interface VisionControlsProps {
  enabled: boolean;
  cameraStatus: CameraStatus;
  trackingStatus: TrackingStatus;
  detectedHands: number;
  debugVisible: boolean;
  onToggle: () => void;
  onToggleDebug: () => void;
}

function getStatusLabel(
  enabled: boolean,
  cameraStatus: CameraStatus,
  trackingStatus: TrackingStatus,
  detectedHands: number,
): string {
  if (!enabled) {
    return 'Vision Off';
  }

  if (
    cameraStatus === 'denied' ||
    cameraStatus === 'unavailable' ||
    cameraStatus === 'error'
  ) {
    return 'Camera Error';
  }

  if (cameraStatus === 'starting') {
    return 'Initialising Camera';
  }

  if (trackingStatus === 'error') {
    return 'Tracking Error';
  }

  if (trackingStatus === 'initializing') {
    return 'Initialising Model';
  }

  if (cameraStatus === 'active') {
    if (detectedHands === 0) {
      return trackingStatus === 'ready'
        ? 'Camera Ready'
        : 'Searching for Hands · 0';
    }
    return `Hand Detected · ${detectedHands}`;
  }

  return 'Initialising Camera';
}

export function VisionControls({
  enabled,
  cameraStatus,
  trackingStatus,
  detectedHands,
  debugVisible,
  onToggle,
  onToggleDebug,
}: VisionControlsProps) {
  const label = getStatusLabel(
    enabled,
    cameraStatus,
    trackingStatus,
    detectedHands,
  );

  const hasError =
    enabled &&
    (trackingStatus === 'error' ||
      cameraStatus === 'denied' ||
      cameraStatus === 'unavailable' ||
      cameraStatus === 'error');

  const isLoading =
    enabled &&
    !hasError &&
    (cameraStatus === 'starting' || trackingStatus === 'initializing');

  const isHealthyActive = enabled && cameraStatus === 'active' && !hasError && !isLoading;

  const dotClass = !enabled
    ? 'status-dot'
    : hasError
      ? 'status-dot status-dot-error'
      : isLoading
        ? 'status-dot status-dot-loading'
        : isHealthyActive
          ? 'status-dot status-dot-loaded'
          : 'status-dot';

  return (
    <div className="vision-controls-group">
      <button
        type="button"
        data-tour="vision-toggle"
        className={enabled ? 'vision-toggle vision-toggle-active' : 'vision-toggle'}
        aria-pressed={enabled}
        onClick={onToggle}
        title="Enable or disable webcam and hand-gesture recognition"
      >
        <span className={dotClass} aria-hidden="true" />
        <span>{label}</span>
      </button>

      {enabled ? (
        <button
          type="button"
          className={debugVisible ? 'debug-toggle debug-toggle-active' : 'debug-toggle'}
          aria-pressed={debugVisible}
          onClick={onToggleDebug}
          title="Toggle gesture recognition debugger"
        >
          Debug
        </button>
      ) : null}
    </div>
  );
}
