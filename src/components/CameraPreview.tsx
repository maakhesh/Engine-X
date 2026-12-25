import { useEffect, useRef } from 'react';
import type { GestureController } from '../interaction/gestureController';
import type { CameraManager } from '../vision/cameraManager';
import type { GestureRecognizer } from '../vision/gestureRecognition';
import type { HandTracker } from '../vision/handTracker';
import {
  projectVideoPointToClient,
  renderHandLandmarks,
  syncOverlayCanvasSize,
} from '../vision/landmarkRenderer';
import type { CameraStatus, TrackingStatus } from '../vision/visionTypes';
import type { GestureDebugSnapshot } from './GestureDebugPanel';

interface CameraPreviewProps {
  enabled: boolean;
  cameraStatus: CameraStatus;
  trackingStatus: TrackingStatus;
  errorMessage: string | null;
  debugVisible: boolean;
  cameraManager: CameraManager;
  handTracker: HandTracker;
  gestureRecognizer: GestureRecognizer;
  gestureController: GestureController;
  onDetectedHandsChange: (count: number) => void;
  onDebugUpdate: (snapshot: GestureDebugSnapshot) => void;
  onStop: () => void;
}

const DEBUG_UPDATE_INTERVAL_MS = 100;

export function CameraPreview({
  enabled,
  cameraStatus,
  trackingStatus,
  errorMessage,
  debugVisible,
  cameraManager,
  handTracker,
  gestureRecognizer,
  gestureController,
  onDetectedHandsChange,
  onDebugUpdate,
  onStop,
}: CameraPreviewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastHandCountRef = useRef<number>(0);
  const lastDebugEmitMsRef = useRef<number>(0);
  const debugVisibleRef = useRef<boolean>(debugVisible);
  const onDetectedHandsChangeRef = useRef(onDetectedHandsChange);
  const onDebugUpdateRef = useRef(onDebugUpdate);

  useEffect(() => {
    debugVisibleRef.current = debugVisible;
  }, [debugVisible]);

  useEffect(() => {
    onDetectedHandsChangeRef.current = onDetectedHandsChange;
  }, [onDetectedHandsChange]);

  useEffect(() => {
    onDebugUpdateRef.current = onDebugUpdate;
  }, [onDebugUpdate]);

  useEffect(() => {
    const video = videoRef.current;
    if (!enabled || !video) {
      return;
    }

    cameraManager.attachVideo(video);

    return () => {
      cameraManager.attachVideo(null);
    };
  }, [enabled, cameraManager]);

  // Separate vision processing + landmark overlay loop (never triggers per-frame React renders).
  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const canTrack =
      enabled &&
      cameraStatus === 'active' &&
      (trackingStatus === 'ready' || trackingStatus === 'tracking') &&
      video !== null &&
      canvas !== null;

    if (!canTrack) {
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
      }
      if (lastHandCountRef.current !== 0) {
        lastHandCountRef.current = 0;
        onDetectedHandsChangeRef.current(0);
      }
      return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    let canvasMetrics = syncOverlayCanvasSize(
      canvas,
      window.innerWidth,
      window.innerHeight,
    );

    const handleResize = (): void => {
      canvasMetrics = syncOverlayCanvasSize(
        canvas,
        window.innerWidth,
        window.innerHeight,
      );
    };
    window.addEventListener('resize', handleResize);

    const projectedCursor = { x: 0, y: 0 };
    let rafId = 0;
    let cancelled = false;

    const processLoop = (timestampMs: number): void => {
      if (cancelled) {
        return;
      }

      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        const trackingResult = handTracker.processFrame(video, timestampMs);
        const gestureResult = gestureRecognizer.recognize(trackingResult);

        let cursorX: number | null = null;
        let cursorY: number | null = null;
        if (gestureResult.perHand.length > 0) {
          const mid = gestureResult.perHand[0].pinchMidpoint;
          if (
            projectVideoPointToClient(
              mid.x,
              mid.y,
              video,
              canvasMetrics.width,
              canvasMetrics.height,
              projectedCursor,
            )
          ) {
            cursorX = projectedCursor.x;
            cursorY = projectedCursor.y;
          }
        }

        gestureController.handleGesture(gestureResult, cursorX, cursorY);

        renderHandLandmarks(
          ctx,
          canvasMetrics.width,
          canvasMetrics.height,
          canvasMetrics.dpr,
          video,
          trackingResult,
        );

        const count = trackingResult.hands.length;
        if (count !== lastHandCountRef.current) {
          lastHandCountRef.current = count;
          onDetectedHandsChangeRef.current(count);
        }

        if (
          debugVisibleRef.current &&
          timestampMs - lastDebugEmitMsRef.current >= DEBUG_UPDATE_INTERVAL_MS
        ) {
          lastDebugEmitMsRef.current = timestampMs;
          onDebugUpdateRef.current({
            handCount: gestureResult.handCount,
            gesture: gestureResult.gesture,
            confidence: gestureResult.confidence,
            lifecycleState: gestureResult.lifecycleState,
            perHand: gestureResult.perHand.map((h) => ({
              handedness: h.handedness,
              gesture: h.gesture,
              confidence: h.confidence,
            })),
            twoHandDistance: gestureResult.twoHand?.detected
              ? gestureResult.twoHand.handDistance
              : null,
            twoHandDelta: gestureResult.twoHand?.detected
              ? gestureResult.twoHand.distanceDelta
              : null,
          });
        }
      }

      rafId = window.requestAnimationFrame(processLoop);
    };

    rafId = window.requestAnimationFrame(processLoop);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      gestureRecognizer.reset();
      gestureController.reset();
      if (lastHandCountRef.current !== 0) {
        lastHandCountRef.current = 0;
        onDetectedHandsChangeRef.current(0);
      }
    };
  }, [
    enabled,
    cameraStatus,
    trackingStatus,
    handTracker,
    gestureRecognizer,
    gestureController,
  ]);

  if (!enabled) {
    return null;
  }

  const isStreamActive = cameraStatus === 'active';
  const hasCameraError =
    cameraStatus === 'denied' ||
    cameraStatus === 'unavailable' ||
    cameraStatus === 'error';
  const hasTrackingError = trackingStatus === 'error';
  const showToast = cameraStatus === 'starting' || hasCameraError || hasTrackingError;

  return (
    <>
      <div
        className={
          isStreamActive
            ? 'webcam-backdrop webcam-backdrop-active'
            : 'webcam-backdrop'
        }
        aria-hidden="true"
      >
        <video
          ref={videoRef}
          className="webcam-backdrop-video"
          autoPlay
          playsInline
          muted
        />
      </div>

      <div
        className={
          isStreamActive ? 'webcam-scrim webcam-scrim-active' : 'webcam-scrim'
        }
        aria-hidden="true"
      />

      <canvas
        ref={canvasRef}
        className="landmark-overlay-canvas"
        aria-hidden="true"
      />

      {showToast ? (
        <aside
          className={
            hasCameraError || hasTrackingError
              ? 'webcam-status-toast webcam-status-toast-error'
              : 'webcam-status-toast'
          }
          role={hasCameraError || hasTrackingError ? 'alert' : 'status'}
          aria-live="polite"
        >
          <span>
            {hasCameraError || hasTrackingError
              ? errorMessage ?? 'Camera or tracking unavailable.'
              : 'Initialising webcam…'}
          </span>
          <button
            type="button"
            className="webcam-toast-dismiss"
            onClick={onStop}
          >
            {hasCameraError || hasTrackingError ? 'Dismiss' : 'Cancel'}
          </button>
        </aside>
      ) : null}
    </>
  );
}
