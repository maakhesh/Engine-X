import {
  DEFAULT_GESTURE_REGISTRY,
  distance2D,
  distance3D,
  jointStraightness,
  type GestureDefinition,
  type GestureEvaluationContext,
  type HandFeatureSnapshot,
} from './gestureRegistry';
import type {
  GestureLifecycleState,
  GestureRecognitionResult,
  GestureType,
  HandTrackingResult,
  NormalizedLandmark,
  SingleHandAnalysis,
  TwoHandAnalysis,
} from './visionTypes';

export interface GestureRecognizer {
  recognize(trackingResult: HandTrackingResult): GestureRecognitionResult;
  reset(): void;
}

const EMA_ALPHA = 0.38;
const EXTENSION_BOOL_THRESHOLD = 0.58;

function createFeatureSnapshot(): HandFeatureSnapshot {
  return {
    palmScale: 1,
    thumbExtension: 0,
    indexExtension: 0,
    middleExtension: 0,
    ringExtension: 0,
    pinkyExtension: 0,
    pinchDistance: 1,
    indexTipDistance: 0,
    motion: { vx: 0, vy: 0, speed: 0 },
  };
}

function createSingleHandAnalysis(): SingleHandAnalysis {
  return {
    handedness: 'Unknown',
    gesture: 'none',
    confidence: 0,
    fingers: {
      thumb: false,
      index: false,
      middle: false,
      ring: false,
      pinky: false,
    },
    pinchDistance: 1,
    pinchMidpoint: { x: 0.5, y: 0.5 },
    palmCenter: { x: 0.5, y: 0.5 },
    handOpenness: 0,
    wristRoll: 0,
    wristPitch: 0,
    motion: { vx: 0, vy: 0, speed: 0 },
  };
}

function computeFingerExtension(
  landmarks: readonly NormalizedLandmark[],
  mcpIdx: number,
  pipIdx: number,
  dipIdx: number,
  tipIdx: number,
): number {
  const wrist = landmarks[0];
  const mcp = landmarks[mcpIdx];
  const pip = landmarks[pipIdx];
  const dip = landmarks[dipIdx];
  const tip = landmarks[tipIdx];

  const angleScore =
    0.6 * jointStraightness(mcp, pip, tip) +
    0.4 * jointStraightness(pip, dip, tip);

  const wristToTip = distance3D(wrist, tip);
  const wristToPip = Math.max(distance3D(wrist, pip), 1e-4);
  const ratio = wristToTip / wristToPip;
  const distScore = Math.max(0, Math.min(1, (ratio - 0.92) / 0.42));

  return 0.55 * angleScore + 0.45 * distScore;
}

function computeThumbExtension(
  landmarks: readonly NormalizedLandmark[],
  palmScale: number,
): number {
  const cmc = landmarks[1];
  const mcp = landmarks[2];
  const ip = landmarks[3];
  const tip = landmarks[4];
  const pinkyMcp = landmarks[17];

  const angleScore =
    jointStraightness(cmc, mcp, tip) * 0.5 +
    jointStraightness(mcp, ip, tip) * 0.5;
  const tipToPinkyBase = distance3D(tip, pinkyMcp) / palmScale;
  const reachScore = Math.max(0, Math.min(1, (tipToPinkyBase - 0.48) / 0.55));

  return 0.5 * angleScore + 0.5 * reachScore;
}

/**
 * Custom geometric & temporally smoothed gesture recognizer consuming MediaPipe landmarks.
 * Reuses preallocated buffers to avoid per-frame GC pressure.
 */
export class CustomGestureRecognizer implements GestureRecognizer {
  private readonly registry: readonly GestureDefinition[];
  private readonly smoothedScores = new Map<GestureType, number>();
  private readonly cooldownUntilMs = new Map<GestureType, number>();

  private activeGesture: GestureType = 'none';
  private pendingGesture: GestureType = 'none';
  private pendingStartMs = 0;
  private lifecycleState: GestureLifecycleState = 'idle';

  private prevTimestampMs = 0;
  private prevCenters: Array<{ x: number; y: number; valid: boolean }> = [
    { x: 0, y: 0, valid: false },
    { x: 0, y: 0, valid: false },
  ];
  private smoothedKinematics: Array<{
    valid: boolean;
    midX: number;
    midY: number;
    palmX: number;
    palmY: number;
    pinchDist: number;
    openness: number;
    roll: number;
    pitch: number;
  }> = [
    { valid: false, midX: 0.5, midY: 0.5, palmX: 0.5, palmY: 0.5, pinchDist: 1, openness: 0, roll: 0, pitch: 0 },
    { valid: false, midX: 0.5, midY: 0.5, palmX: 0.5, palmY: 0.5, pinchDist: 1, openness: 0, roll: 0, pitch: 0 },
  ];
  private prevInterHandDistance = 0;
  private hadTwoHands = false;

  private readonly featurePool: [HandFeatureSnapshot, HandFeatureSnapshot] = [
    createFeatureSnapshot(),
    createFeatureSnapshot(),
  ];
  private readonly perHandPool: [SingleHandAnalysis, SingleHandAnalysis] = [
    createSingleHandAnalysis(),
    createSingleHandAnalysis(),
  ];
  private readonly activePerHand: SingleHandAnalysis[] = [];
  private readonly twoHandAnalysis: TwoHandAnalysis = {
    detected: false,
    handDistance: 0,
    distanceDelta: 0,
    leftGesture: 'none',
    rightGesture: 'none',
    simultaneousGesture: false,
  };
  private readonly evalContext: GestureEvaluationContext = {
    handCount: 0,
    primaryHand: null,
    secondaryHand: null,
    interHandDistance: 0,
    interHandDistanceDelta: 0,
  };
  private readonly singleHandContext: GestureEvaluationContext = {
    handCount: 1,
    primaryHand: null,
    secondaryHand: null,
    interHandDistance: 0,
    interHandDistanceDelta: 0,
  };
  private readonly reusableResult: {
    gesture: GestureType;
    confidence: number;
    lifecycleState: GestureLifecycleState;
    handedness: 'Left' | 'Right' | 'Unknown';
    timestampMs: number;
    handCount: number;
    perHand: SingleHandAnalysis[];
    twoHand: TwoHandAnalysis | null;
  } = {
    gesture: 'none',
    confidence: 0,
    lifecycleState: 'idle',
    handedness: 'Unknown',
    timestampMs: 0,
    handCount: 0,
    perHand: this.activePerHand,
    twoHand: null,
  };

  constructor(registry: readonly GestureDefinition[] = DEFAULT_GESTURE_REGISTRY) {
    this.registry = registry;
    for (const def of registry) {
      this.smoothedScores.set(def.id, 0);
    }
  }

  public recognize(trackingResult: HandTrackingResult): GestureRecognitionResult {
    const timestampMs = trackingResult.timestampMs;
    const dtSec =
      this.prevTimestampMs > 0 && timestampMs > this.prevTimestampMs
        ? Math.min((timestampMs - this.prevTimestampMs) / 1000, 0.25)
        : 0;
    this.prevTimestampMs = timestampMs;

    const handCount = Math.min(trackingResult.hands.length, 2);
    this.activePerHand.length = handCount;

    for (let h = 0; h < handCount; h += 1) {
      const tracked = trackingResult.hands[h];
      const features = this.featurePool[h];
      const analysis = this.perHandPool[h];
      this.activePerHand[h] = analysis;

      this.extractFeatures(tracked.landmarks, features, h, dtSec);
      this.updateHandKinematics(tracked.landmarks, features, analysis, h);

      analysis.handedness = tracked.handedness;
      analysis.pinchDistance = features.pinchDistance;
      analysis.motion.vx = features.motion.vx;
      analysis.motion.vy = features.motion.vy;
      analysis.motion.speed = features.motion.speed;

      analysis.fingers.thumb = features.thumbExtension >= EXTENSION_BOOL_THRESHOLD;
      analysis.fingers.index = features.indexExtension >= EXTENSION_BOOL_THRESHOLD;
      analysis.fingers.middle = features.middleExtension >= EXTENSION_BOOL_THRESHOLD;
      analysis.fingers.ring = features.ringExtension >= EXTENSION_BOOL_THRESHOLD;
      analysis.fingers.pinky = features.pinkyExtension >= EXTENSION_BOOL_THRESHOLD;

      const singleBest = this.evaluateSingleHandBest(features);
      analysis.gesture = singleBest.gesture;
      analysis.confidence = singleBest.score;
    }

    for (let h = handCount; h < 2; h += 1) {
      this.prevCenters[h].valid = false;
      this.smoothedKinematics[h].valid = false;
    }

    let interHandDist = 0;
    let interHandDelta = 0;

    if (handCount === 2) {
      const palm0 = trackingResult.hands[0].landmarks[9];
      const palm1 = trackingResult.hands[1].landmarks[9];
      interHandDist = distance2D(palm0, palm1);
      interHandDelta = this.hadTwoHands ? interHandDist - this.prevInterHandDistance : 0;
      this.prevInterHandDistance = interHandDist;
      this.hadTwoHands = true;

      const h0 = this.activePerHand[0];
      const h1 = this.activePerHand[1];
      this.twoHandAnalysis.detected = true;
      this.twoHandAnalysis.handDistance = interHandDist;
      this.twoHandAnalysis.distanceDelta = interHandDelta;
      this.twoHandAnalysis.leftGesture =
        h0.handedness === 'Left'
          ? h0.gesture
          : h1.handedness === 'Left'
            ? h1.gesture
            : h0.gesture;
      this.twoHandAnalysis.rightGesture =
        h0.handedness === 'Right'
          ? h0.gesture
          : h1.handedness === 'Right'
            ? h1.gesture
            : h1.gesture;
      this.twoHandAnalysis.simultaneousGesture =
        h0.gesture !== 'none' && h1.gesture !== 'none';
    } else {
      this.hadTwoHands = false;
      this.prevInterHandDistance = 0;
      this.twoHandAnalysis.detected = false;
      this.twoHandAnalysis.handDistance = 0;
      this.twoHandAnalysis.distanceDelta = 0;
      this.twoHandAnalysis.leftGesture = 'none';
      this.twoHandAnalysis.rightGesture = 'none';
      this.twoHandAnalysis.simultaneousGesture = false;
    }

    this.evalContext.handCount = handCount;
    this.evalContext.primaryHand = handCount >= 1 ? this.featurePool[0] : null;
    this.evalContext.secondaryHand = handCount >= 2 ? this.featurePool[1] : null;
    this.evalContext.interHandDistance = interHandDist;
    this.evalContext.interHandDistanceDelta = interHandDelta;

    let topCandidate: GestureDefinition | null = null;
    let topCandidateScore = 0;

    for (let i = 0; i < this.registry.length; i += 1) {
      const def = this.registry[i];
      const rawScore =
        handCount >= def.requiredHands ? def.evaluate(this.evalContext) : 0;
      const prevSmoothed = this.smoothedScores.get(def.id) ?? 0;
      const smoothed = EMA_ALPHA * rawScore + (1 - EMA_ALPHA) * prevSmoothed;
      this.smoothedScores.set(def.id, smoothed);

      if (
        smoothed >= def.activationThreshold &&
        (topCandidate === null ||
          smoothed > topCandidateScore + 0.04 ||
          (Math.abs(smoothed - topCandidateScore) <= 0.04 &&
            def.priority > topCandidate.priority))
      ) {
        topCandidate = def;
        topCandidateScore = smoothed;
      }
    }

    this.updateLifecycleState(topCandidate, timestampMs);

    const activeDef = this.registry.find((d) => d.id === this.activeGesture);
    const displayGesture =
      this.activeGesture !== 'none'
        ? this.activeGesture
        : this.pendingGesture;
    const displayScore =
      displayGesture !== 'none'
        ? this.smoothedScores.get(displayGesture) ?? 0
        : topCandidateScore;

    this.reusableResult.gesture = this.activeGesture;
    this.reusableResult.confidence =
      this.activeGesture !== 'none' && activeDef
        ? this.smoothedScores.get(activeDef.id) ?? 0
        : displayScore;
    this.reusableResult.lifecycleState = this.lifecycleState;
    this.reusableResult.handedness =
      handCount >= 1 ? this.activePerHand[0].handedness : 'Unknown';
    this.reusableResult.timestampMs = timestampMs;
    this.reusableResult.handCount = handCount;
    this.reusableResult.twoHand = handCount === 2 ? this.twoHandAnalysis : null;

    return this.reusableResult;
  }

  public reset(): void {
    this.activeGesture = 'none';
    this.pendingGesture = 'none';
    this.pendingStartMs = 0;
    this.lifecycleState = 'idle';
    this.prevTimestampMs = 0;
    this.hadTwoHands = false;
    this.prevInterHandDistance = 0;
    this.prevCenters[0].valid = false;
    this.prevCenters[1].valid = false;
    this.smoothedKinematics[0].valid = false;
    this.smoothedKinematics[1].valid = false;
    this.activePerHand.length = 0;
    this.cooldownUntilMs.clear();

    for (const key of this.smoothedScores.keys()) {
      this.smoothedScores.set(key, 0);
    }
  }

  private extractFeatures(
    landmarks: readonly NormalizedLandmark[],
    out: HandFeatureSnapshot,
    handIndex: number,
    dtSec: number,
  ): void {
    const wrist = landmarks[0];
    const middleMcp = landmarks[9];
    const palmScale = Math.max(distance3D(wrist, middleMcp), 0.01);

    out.palmScale = palmScale;
    out.thumbExtension = computeThumbExtension(landmarks, palmScale);
    out.indexExtension = computeFingerExtension(landmarks, 5, 6, 7, 8);
    out.middleExtension = computeFingerExtension(landmarks, 9, 10, 11, 12);
    out.ringExtension = computeFingerExtension(landmarks, 13, 14, 15, 16);
    out.pinkyExtension = computeFingerExtension(landmarks, 17, 18, 19, 20);
    out.pinchDistance = distance3D(landmarks[4], landmarks[8]) / palmScale;
    out.indexTipDistance = distance3D(landmarks[5], landmarks[8]) / palmScale;

    const prev = this.prevCenters[handIndex];
    if (prev.valid && dtSec > 0) {
      const vx = (middleMcp.x - prev.x) / dtSec;
      const vy = (middleMcp.y - prev.y) / dtSec;
      out.motion.vx = vx;
      out.motion.vy = vy;
      out.motion.speed = Math.sqrt(vx * vx + vy * vy);
    } else {
      out.motion.vx = 0;
      out.motion.vy = 0;
      out.motion.speed = 0;
    }
    prev.x = middleMcp.x;
    prev.y = middleMcp.y;
    prev.valid = true;
  }

  private updateHandKinematics(
    landmarks: readonly NormalizedLandmark[],
    features: HandFeatureSnapshot,
    analysis: SingleHandAnalysis,
    handIndex: number,
  ): void {
    const thumbTip = landmarks[4];
    const indexTip = landmarks[8];
    const wrist = landmarks[0];
    const indexMcp = landmarks[5];
    const middleMcp = landmarks[9];
    const pinkyMcp = landmarks[17];

    const rawMidX = (thumbTip.x + indexTip.x) * 0.5;
    const rawMidY = (thumbTip.y + indexTip.y) * 0.5;
    // Measure remaining 3 fingers so opening/closing hand works smoothly even while thumb+index pinch
    const rawOpenness =
      (features.middleExtension +
        features.ringExtension +
        features.pinkyExtension) /
      3;

    // Roll in image plane from index MCP -> pinky MCP across palm
    const rawRoll = Math.atan2(
      pinkyMcp.y - indexMcp.y,
      pinkyMcp.x - indexMcp.x,
    );
    // Pitch from wrist -> middle MCP depth/vertical tilt
    const palmDy = middleMcp.y - wrist.y;
    const palmDz = middleMcp.z - wrist.z;
    const rawPitch = Math.atan2(palmDz, Math.max(Math.abs(palmDy), 0.02));

    const smooth = this.smoothedKinematics[handIndex];
    if (!smooth.valid) {
      smooth.midX = rawMidX;
      smooth.midY = rawMidY;
      smooth.palmX = middleMcp.x;
      smooth.palmY = middleMcp.y;
      smooth.pinchDist = features.pinchDistance;
      smooth.openness = rawOpenness;
      smooth.roll = rawRoll;
      smooth.pitch = rawPitch;
      smooth.valid = true;
    } else {
      const kAlpha = 0.42;
      smooth.midX = kAlpha * rawMidX + (1 - kAlpha) * smooth.midX;
      smooth.midY = kAlpha * rawMidY + (1 - kAlpha) * smooth.midY;
      smooth.palmX = kAlpha * middleMcp.x + (1 - kAlpha) * smooth.palmX;
      smooth.palmY = kAlpha * middleMcp.y + (1 - kAlpha) * smooth.palmY;
      smooth.pinchDist = 0.4 * features.pinchDistance + 0.6 * smooth.pinchDist;
      smooth.openness = 0.35 * rawOpenness + 0.65 * smooth.openness;

      // Shortest angular difference to avoid wrap-around jumps at +-PI
      let dRoll = rawRoll - smooth.roll;
      if (dRoll > Math.PI) dRoll -= Math.PI * 2;
      if (dRoll < -Math.PI) dRoll += Math.PI * 2;
      smooth.roll += kAlpha * dRoll;

      let dPitch = rawPitch - smooth.pitch;
      if (dPitch > Math.PI) dPitch -= Math.PI * 2;
      if (dPitch < -Math.PI) dPitch += Math.PI * 2;
      smooth.pitch += kAlpha * dPitch;
    }

    analysis.pinchDistance = smooth.pinchDist;
    analysis.pinchMidpoint.x = smooth.midX;
    analysis.pinchMidpoint.y = smooth.midY;
    analysis.palmCenter.x = smooth.palmX;
    analysis.palmCenter.y = smooth.palmY;
    analysis.handOpenness = smooth.openness;
    analysis.wristRoll = smooth.roll;
    analysis.wristPitch = smooth.pitch;
  }

  private evaluateSingleHandBest(
    features: HandFeatureSnapshot,
  ): { gesture: GestureType; score: number } {
    this.singleHandContext.primaryHand = features;
    let bestGesture: GestureType = 'none';
    let bestScore = 0;

    for (let i = 0; i < this.registry.length; i += 1) {
      const def = this.registry[i];
      if (def.requiredHands !== 1) {
        continue;
      }
      const score = def.evaluate(this.singleHandContext);
      if (score >= def.activationThreshold && score > bestScore) {
        bestScore = score;
        bestGesture = def.id;
      }
    }

    return { gesture: bestGesture, score: bestScore };
  }

  private updateLifecycleState(
    topCandidate: GestureDefinition | null,
    timestampMs: number,
  ): void {
    if (this.activeGesture !== 'none') {
      const activeDef = this.registry.find((d) => d.id === this.activeGesture);
      const currentScore = this.smoothedScores.get(this.activeGesture) ?? 0;

      if (!activeDef || currentScore < activeDef.releaseThreshold) {
        const cooldownMs = activeDef?.cooldownDurationMs ?? 200;
        this.cooldownUntilMs.set(this.activeGesture, timestampMs + cooldownMs);
        this.activeGesture = 'none';
        this.pendingGesture = 'none';
        this.lifecycleState = 'cooldown';
      } else {
        this.lifecycleState = 'active';
        return;
      }
    }

    if (!topCandidate) {
      this.pendingGesture = 'none';
      const anyCooldown = Array.from(this.cooldownUntilMs.values()).some(
        (until) => timestampMs < until,
      );
      this.lifecycleState = anyCooldown ? 'cooldown' : 'idle';
      return;
    }

    const cooldownUntil = this.cooldownUntilMs.get(topCandidate.id) ?? 0;
    if (timestampMs < cooldownUntil) {
      this.pendingGesture = 'none';
      this.lifecycleState = 'cooldown';
      return;
    }

    if (this.pendingGesture !== topCandidate.id) {
      this.pendingGesture = topCandidate.id;
      this.pendingStartMs = timestampMs;
      this.lifecycleState = 'pending';
      return;
    }

    if (timestampMs - this.pendingStartMs >= topCandidate.activationDurationMs) {
      this.activeGesture = topCandidate.id;
      this.pendingGesture = 'none';
      this.lifecycleState = 'active';
    } else {
      this.lifecycleState = 'pending';
    }
  }
}

export class PlaceholderGestureRecognizer implements GestureRecognizer {
  private readonly reusableResult: GestureRecognitionResult = {
    gesture: 'none',
    confidence: 0,
    lifecycleState: 'idle',
    timestampMs: 0,
    handCount: 0,
    perHand: [],
    twoHand: null,
  };

  public recognize(trackingResult: HandTrackingResult): GestureRecognitionResult {
    return {
      ...this.reusableResult,
      timestampMs: trackingResult.timestampMs,
    };
  }

  public reset(): void {}
}
