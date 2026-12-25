import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type {
  Handedness,
  HandTrackingResult,
  NormalizedLandmark,
  TrackedHand,
  TrackingStatus,
} from './visionTypes';

export const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';

export const MEDIAPIPE_HAND_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task';

const MAX_HANDS = 2;
const LANDMARKS_PER_HAND = 21;

export interface HandTrackerStateSnapshot {
  status: TrackingStatus;
  errorMessage: string | null;
}

type HandTrackerStatusListener = (snapshot: HandTrackerStateSnapshot) => void;

export interface HandTracker {
  initialize(): Promise<void>;
  processFrame(video: HTMLVideoElement, timestampMs: number): HandTrackingResult;
  getStatus(): TrackingStatus;
  getErrorMessage(): string | null;
  onStatusChange(listener: HandTrackerStatusListener): () => void;
  dispose(): void;
}

function createPreallocatedHand(): TrackedHand {
  const landmarks: NormalizedLandmark[] = [];
  for (let i = 0; i < LANDMARKS_PER_HAND; i += 1) {
    landmarks.push({ x: 0, y: 0, z: 0, visibility: 1 });
  }
  return {
    handedness: 'Unknown',
    score: 0,
    landmarks,
  };
}

function parseHandedness(label: string | undefined): Handedness {
  if (label === 'Left' || label === 'Right') {
    return label;
  }
  return 'Unknown';
}

/**
 * MediaPipe Hand Landmarker implementation for VIDEO mode.
 * Independent of React and Three.js; reuses preallocated output structures
 * to avoid per-frame object allocation.
 */
export class MediaPipeHandTracker implements HandTracker {
  private landmarker: HandLandmarker | null = null;
  private initPromise: Promise<void> | null = null;
  private status: TrackingStatus = 'uninitialized';
  private errorMessage: string | null = null;
  private lastVideoTime = -1;
  private lastTimestampMs = 0;
  private disposed = false;
  private initSequence = 0;

  private readonly listeners = new Set<HandTrackerStatusListener>();
  private readonly handPool: TrackedHand[] = [
    createPreallocatedHand(),
    createPreallocatedHand(),
  ];
  private readonly activeHands: TrackedHand[] = [];
  private readonly reusableResult: {
    timestampMs: number;
    hands: TrackedHand[];
  } = {
    timestampMs: 0,
    hands: this.activeHands,
  };

  public getStatus(): TrackingStatus {
    return this.status;
  }

  public getErrorMessage(): string | null {
    return this.errorMessage;
  }

  public onStatusChange(listener: HandTrackerStatusListener): () => void {
    this.listeners.add(listener);
    listener({ status: this.status, errorMessage: this.errorMessage });
    return () => {
      this.listeners.delete(listener);
    };
  }

  public async initialize(): Promise<void> {
    this.disposed = false;

    if (this.landmarker) {
      if (this.status === 'uninitialized') {
        this.updateStatus('ready', null);
      }
      return;
    }

    if (this.initPromise) {
      return this.initPromise;
    }

    const currentInitId = ++this.initSequence;
    this.updateStatus('initializing', null);

    this.initPromise = (async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
        if (this.disposed || this.initSequence !== currentInitId) {
          return;
        }

        const instance = await this.createLandmarkerWithFallback(vision);
        if (this.disposed || this.initSequence !== currentInitId) {
          instance.close();
          return;
        }

        this.landmarker = instance;
        this.lastVideoTime = -1;
        this.lastTimestampMs = 0;
        this.updateStatus('ready', null);
      } catch (error: unknown) {
        if (this.disposed || this.initSequence !== currentInitId) {
          return;
        }
        const message =
          error instanceof Error
            ? error.message
            : 'Failed to initialize MediaPipe Hand Landmarker.';
        console.error('[Engine Explorer] HandTracker initialization error:', error);
        this.updateStatus('error', message);
      } finally {
        this.initPromise = null;
      }
    })();

    return this.initPromise;
  }

  public processFrame(video: HTMLVideoElement, timestampMs: number): HandTrackingResult {
    if (
      !this.landmarker ||
      this.disposed ||
      video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
      video.videoWidth === 0 ||
      video.videoHeight === 0
    ) {
      this.activeHands.length = 0;
      this.reusableResult.timestampMs = timestampMs;
      return this.reusableResult;
    }

    // Avoid reprocessing the same decoded video frame.
    if (video.currentTime === this.lastVideoTime) {
      return this.reusableResult;
    }
    this.lastVideoTime = video.currentTime;

    const monotonicTimestamp =
      timestampMs > this.lastTimestampMs ? timestampMs : this.lastTimestampMs + 1;
    this.lastTimestampMs = monotonicTimestamp;
    this.reusableResult.timestampMs = monotonicTimestamp;

    try {
      const mpResult = this.landmarker.detectForVideo(video, monotonicTimestamp);

      if (this.status === 'ready') {
        this.updateStatus('tracking', null);
      }

      const detectedCount = Math.min(mpResult.landmarks.length, MAX_HANDS);
      this.activeHands.length = detectedCount;

      for (let h = 0; h < detectedCount; h += 1) {
        const sourceLandmarks = mpResult.landmarks[h];
        const targetHand = this.handPool[h];
        this.activeHands[h] = targetHand;

        const handednessCategory = mpResult.handedness?.[h]?.[0];
        targetHand.handedness = parseHandedness(handednessCategory?.categoryName);
        targetHand.score = handednessCategory?.score ?? 0;

        const count = Math.min(sourceLandmarks.length, LANDMARKS_PER_HAND);
        for (let i = 0; i < count; i += 1) {
          const src = sourceLandmarks[i];
          const dst = targetHand.landmarks[i];
          dst.x = src.x;
          dst.y = src.y;
          dst.z = src.z;
          dst.visibility = src.visibility;
        }
      }
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Hand tracking frame error.';
      console.error('[Engine Explorer] HandTracker frame error:', error);
      this.activeHands.length = 0;
      this.updateStatus('error', message);
    }

    return this.reusableResult;
  }

  public dispose(): void {
    this.disposed = true;
    this.initSequence += 1;
    this.activeHands.length = 0;
    this.lastVideoTime = -1;
    this.lastTimestampMs = 0;

    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
    }

    this.updateStatus('uninitialized', null);
  }

  private async createLandmarkerWithFallback(
    vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>,
  ): Promise<HandLandmarker> {
    const baseOptions = {
      modelAssetPath: MEDIAPIPE_HAND_LANDMARKER_MODEL_URL,
    };

    try {
      return await HandLandmarker.createFromOptions(vision, {
        baseOptions: { ...baseOptions, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numHands: MAX_HANDS,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
    } catch {
      return await HandLandmarker.createFromOptions(vision, {
        baseOptions: { ...baseOptions, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numHands: MAX_HANDS,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
    }
  }

  private updateStatus(status: TrackingStatus, errorMessage: string | null): void {
    this.status = status;
    this.errorMessage = errorMessage;
    for (const listener of this.listeners) {
      listener({ status, errorMessage });
    }
  }
}
