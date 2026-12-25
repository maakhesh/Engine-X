import type {
  GestureType,
  HandMotionMetrics,
  NormalizedLandmark,
} from './visionTypes';

export interface HandFeatureSnapshot {
  palmScale: number;
  thumbExtension: number;
  indexExtension: number;
  middleExtension: number;
  ringExtension: number;
  pinkyExtension: number;
  pinchDistance: number;
  indexTipDistance: number;
  motion: HandMotionMetrics;
}

export interface GestureEvaluationContext {
  handCount: number;
  primaryHand: HandFeatureSnapshot | null;
  secondaryHand: HandFeatureSnapshot | null;
  interHandDistance: number;
  interHandDistanceDelta: number;
}

export interface GestureDefinition {
  id: GestureType;
  name: string;
  requiredHands: 1 | 2;
  activationThreshold: number;
  releaseThreshold: number;
  activationDurationMs: number;
  cooldownDurationMs: number;
  priority: number;
  evaluate: (context: GestureEvaluationContext) => number;
}

function clamp01(value: number): number {
  if (value <= 0) {
    return 0;
  }
  if (value >= 1) {
    return 1;
  }
  return value;
}

export function distance3D(a: NormalizedLandmark, b: NormalizedLandmark): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function distance2D(a: NormalizedLandmark, b: NormalizedLandmark): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Computes normalized dot-product alignment in [0, 1] at joint B for segment A->B->C.
 * Returns 1 when straight (180 deg) and 0 when sharply folded.
 */
export function jointStraightness(
  a: NormalizedLandmark,
  b: NormalizedLandmark,
  c: NormalizedLandmark,
): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const bcx = c.x - b.x;
  const bcy = c.y - b.y;
  const bcz = c.z - b.z;

  const lenAB = Math.sqrt(abx * abx + aby * aby + abz * abz);
  const lenBC = Math.sqrt(bcx * bcx + bcy * bcy + bcz * bcz);
  if (lenAB < 1e-5 || lenBC < 1e-5) {
    return 0;
  }

  const dot = (abx * bcx + aby * bcy + abz * bcz) / (lenAB * lenBC);
  // Map cos(theta) from [-0.3, 0.95] -> [0, 1]
  return clamp01((dot + 0.3) / 1.25);
}

function evaluatePinch(hand: HandFeatureSnapshot): number {
  // Pinch: thumb tip and index tip close, while index base-to-tip is not collapsed into a fist.
  const pinchProximity = clamp01((0.55 - hand.pinchDistance) / 0.32);
  const indexNotCollapsed = clamp01((hand.indexTipDistance - 0.38) / 0.35);
  return pinchProximity * indexNotCollapsed;
}

function evaluatePointing(hand: HandFeatureSnapshot): number {
  const indexExtended = clamp01((hand.indexExtension - 0.45) / 0.45);
  const middleCurled = clamp01((0.55 - hand.middleExtension) / 0.4);
  const ringCurled = clamp01((0.55 - hand.ringExtension) / 0.4);
  const pinkyCurled = clamp01((0.55 - hand.pinkyExtension) / 0.4);
  const notPinching = clamp01((hand.pinchDistance - 0.32) / 0.25);

  return (
    indexExtended *
    ((middleCurled + ringCurled + pinkyCurled) / 3) *
    notPinching
  );
}

function evaluateOpenPalm(hand: HandFeatureSnapshot): number {
  const fourFingers =
    (hand.indexExtension +
      hand.middleExtension +
      hand.ringExtension +
      hand.pinkyExtension) /
    4;
  const thumbFactor = clamp01((hand.thumbExtension - 0.25) / 0.5);
  const notPinching = clamp01((hand.pinchDistance - 0.38) / 0.25);
  return clamp01(fourFingers * (0.75 + 0.25 * thumbFactor) * notPinching);
}

function evaluateClosedFist(hand: HandFeatureSnapshot): number {
  const fourCurled =
    (clamp01(1 - hand.indexExtension) +
      clamp01(1 - hand.middleExtension) +
      clamp01(1 - hand.ringExtension) +
      clamp01(1 - hand.pinkyExtension)) /
    4;
  const thumbTucked = clamp01((0.75 - hand.thumbExtension) / 0.45);
  return clamp01(fourCurled * (0.8 + 0.2 * thumbTucked));
}

/**
 * Central gesture registry.
 * Add, remove, or tune gestures here without modifying the tracking or Three.js layers.
 */
export const DEFAULT_GESTURE_REGISTRY: readonly GestureDefinition[] = [
  {
    id: 'two_hand',
    name: 'Two-Hand Gesture',
    requiredHands: 2,
    activationThreshold: 0.7,
    releaseThreshold: 0.45,
    activationDurationMs: 120,
    cooldownDurationMs: 220,
    priority: 5,
    evaluate: (ctx) => {
      if (ctx.handCount < 2 || !ctx.primaryHand || !ctx.secondaryHand) {
        return 0;
      }
      const distFactor = clamp01(ctx.interHandDistance / 0.15);
      return 0.85 * distFactor + 0.15;
    },
  },
  {
    id: 'pinch',
    name: 'Pinch',
    requiredHands: 1,
    activationThreshold: 0.7,
    releaseThreshold: 0.46,
    activationDurationMs: 110,
    cooldownDurationMs: 200,
    priority: 4,
    evaluate: (ctx) => (ctx.primaryHand ? evaluatePinch(ctx.primaryHand) : 0),
  },
  {
    id: 'pointing',
    name: 'Index Pointing',
    requiredHands: 1,
    activationThreshold: 0.7,
    releaseThreshold: 0.46,
    activationDurationMs: 120,
    cooldownDurationMs: 220,
    priority: 3,
    evaluate: (ctx) => (ctx.primaryHand ? evaluatePointing(ctx.primaryHand) : 0),
  },
  {
    id: 'open_palm',
    name: 'Open Palm',
    requiredHands: 1,
    activationThreshold: 0.72,
    releaseThreshold: 0.48,
    activationDurationMs: 130,
    cooldownDurationMs: 220,
    priority: 2,
    evaluate: (ctx) => (ctx.primaryHand ? evaluateOpenPalm(ctx.primaryHand) : 0),
  },
  {
    id: 'closed_fist',
    name: 'Closed Fist',
    requiredHands: 1,
    activationThreshold: 0.72,
    releaseThreshold: 0.48,
    activationDurationMs: 130,
    cooldownDurationMs: 220,
    priority: 1,
    evaluate: (ctx) =>
      ctx.primaryHand ? evaluateClosedFist(ctx.primaryHand) : 0,
  },
];
