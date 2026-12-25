export type CameraStatus =
  | 'idle'
  | 'starting'
  | 'active'
  | 'denied'
  | 'unavailable'
  | 'error';

export type TrackingStatus =
  | 'uninitialized'
  | 'initializing'
  | 'ready'
  | 'tracking'
  | 'paused'
  | 'error';

export type Handedness = 'Left' | 'Right' | 'Unknown';

export interface NormalizedLandmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export interface TrackedHand {
  handedness: Handedness;
  score: number;
  landmarks: NormalizedLandmark[];
}

export interface HandTrackingResult {
  timestampMs: number;
  hands: readonly TrackedHand[];
}

export type GestureType =
  | 'none'
  | 'open_palm'
  | 'closed_fist'
  | 'pointing'
  | 'pinch'
  | 'two_hand';

export type GestureLifecycleState =
  | 'idle'
  | 'pending'
  | 'active'
  | 'cooldown';

export interface FingerExtensionState {
  thumb: boolean;
  index: boolean;
  middle: boolean;
  ring: boolean;
  pinky: boolean;
}

export interface HandMotionMetrics {
  vx: number;
  vy: number;
  speed: number;
}

export interface NormalizedPoint2D {
  x: number;
  y: number;
}

export interface SingleHandAnalysis {
  handedness: Handedness;
  gesture: GestureType;
  confidence: number;
  fingers: FingerExtensionState;
  pinchDistance: number;
  pinchMidpoint: NormalizedPoint2D;
  palmCenter: NormalizedPoint2D;
  handOpenness: number;
  wristRoll: number;
  wristPitch: number;
  motion: HandMotionMetrics;
}

export interface TwoHandAnalysis {
  detected: boolean;
  handDistance: number;
  distanceDelta: number;
  leftGesture: GestureType;
  rightGesture: GestureType;
  simultaneousGesture: boolean;
}

export interface GestureRecognitionResult {
  gesture: GestureType;
  confidence: number;
  lifecycleState: GestureLifecycleState;
  handedness?: Handedness;
  timestampMs: number;
  handCount: number;
  perHand: readonly SingleHandAnalysis[];
  twoHand: TwoHandAnalysis | null;
  metadata?: Readonly<Record<string, number>>;
}

export interface CameraConstraintsConfig {
  width: number;
  height: number;
  frameRate: number;
  facingMode: 'user' | 'environment';
}

export type VisionFrameCallback = (
  video: HTMLVideoElement,
  timestampMs: number,
) => void;
