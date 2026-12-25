import type { GestureRecognitionResult, GestureType } from '../vision/visionTypes';
import type { EngineInteraction } from './engineInteraction';
import type { GestureCooldownConfig, InteractionState } from './interactionTypes';

const DEFAULT_COOLDOWNS_MS: Record<GestureType, number> = {
  none: 0,
  open_palm: 0,
  closed_fist: 200,
  pointing: 250,
  pinch: 0,
  two_hand: 0,
};

const PINCH_ACTIVATE_DISTANCE = 0.42;
const PINCH_RELEASE_DISTANCE = 0.86;
const PINCH_ACTIVATION_HOLD_MS = 90;
const RELEASE_COOLDOWN_MS = 260;

const WRIST_DEADZONE_RAD = 0.008;
const WRIST_ROTATE_SENSITIVITY = 1.35;

const THUMB_INDEX_DEPTH_DEADZONE = 0.008;
const THUMB_INDEX_DEPTH_SENSITIVITY = 1.45;

// Two-hand close-to-far explode gesture thresholds
const TWO_HAND_CLOSE_THRESHOLD = 0.28;
const TWO_HAND_MIN_EXPANSION = 0.22;
const TWO_HAND_MIN_SPEED = 0.45;
const TWO_HAND_EXPLODE_WINDOW_MS = 900;
const TWO_HAND_HOLD_MS = 50;
const TWO_HAND_EXPLODE_COOLDOWN_MS = 2000;

// Open-palm full-screen horizontal whole-engine rotation thresholds.
// A typical edge-to-edge palm sweep spans ~0.80-0.88 of normalized width, so
// 340° per full normalized unit yields ~272°-299° across a natural swipe.
const OPEN_PALM_FULL_SWEEP_RAD = (340 * Math.PI) / 180;
const OPEN_PALM_DISPLACEMENT_DEADZONE = 0.01;
const OPEN_PALM_INTERP_ALPHA = 0.28;
const OPEN_PALM_MIN_OPENNESS = 0.62;
const OPEN_PALM_CONVERGE_EPS_RAD = 0.002;

function normalizeAngleDelta(delta: number): number {
  let d = delta;
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Coordinates recognised gestures, enforces hysteresis, activation delays,
 * cooldowns, and dispatches validated interaction commands to EngineInteraction.
 */
export class GestureController {
  private readonly engineInteraction: EngineInteraction;
  private readonly cooldownsMs: Record<GestureType, number>;
  private readonly lastTriggerByGesture: Partial<Record<GestureType, number>> = {};
  private readonly state: InteractionState = {
    isGrabbing: false,
    activeGesture: 'none',
    lastCommandTimestampMs: 0,
  };

  private pinchPendingSinceMs = 0;
  private releaseCooldownUntilMs = 0;
  private prevWristRoll = 0;
  private prevWristPitch = 0;
  private prevGrabPinchDistance = 0;

  private twoHandCloseRefDist = 0;
  private twoHandCloseTimestampMs = -Infinity;
  private twoHandExpandStartMs = 0;
  private prevTwoHandDist = 0;
  private prevTwoHandTimeMs = 0;
  private explodeCooldownUntilMs = 0;

  private isOpenPalmActive = false;
  private openPalmStartX = 0;
  private openPalmStartEngineYaw = 0;
  private openPalmCurrentYaw = 0;

  constructor(
    engineInteraction: EngineInteraction,
    cooldowns: GestureCooldownConfig = {},
  ) {
    this.engineInteraction = engineInteraction;
    this.cooldownsMs = { ...DEFAULT_COOLDOWNS_MS, ...cooldowns };
  }

  public getState(): Readonly<InteractionState> {
    return this.state;
  }

  public handleGesture(
    result: GestureRecognitionResult,
    cursorClientX: number | null = null,
    cursorClientY: number | null = null,
  ): void {
    const timestampMs = result.timestampMs;
    this.state.activeGesture = result.gesture;

    // Safe handling when all hands leave the camera frame
    if (result.handCount === 0 || result.perHand.length === 0) {
      if (this.state.isGrabbing) {
        this.releaseActiveGrab(timestampMs);
      } else {
        this.engineInteraction.execute({
          type: 'hover_at',
          clientX: -1,
          clientY: -1,
          source: 'hand',
          timestampMs,
        });
      }
      this.pinchPendingSinceMs = 0;
      this.resetTwoHandTracking();
      this.resetOpenPalmTracking();
      return;
    }

    const primary = result.perHand[0];
    const hasCursor = cursorClientX !== null && cursorClientY !== null;

    // 1. Handle active grab: Pinch+Move, Thumb-Index Depth, Pinch+Wrist Rotation, and Release
    if (this.state.isGrabbing) {
      this.resetOpenPalmTracking();
      const shouldRelease = primary.pinchDistance > PINCH_RELEASE_DISTANCE;
      if (shouldRelease || !this.engineInteraction.isGrabbing()) {
        this.releaseActiveGrab(timestampMs);
        return;
      }

      if (hasCursor) {
        this.engineInteraction.execute({
          type: 'grab_move',
          clientX: cursorClientX,
          clientY: cursorClientY,
          source: 'hand',
          timestampMs,
        });
      }

      // Continuous thumb-tip (4) to index-tip (8) distance change relative to grab start/prev
      // Spreading apart (+delta) -> closer to camera; bringing together (-delta) -> farther away
      const deltaPinch = primary.pinchDistance - this.prevGrabPinchDistance;
      this.prevGrabPinchDistance = primary.pinchDistance;
      if (Math.abs(deltaPinch) > THUMB_INDEX_DEPTH_DEADZONE) {
        this.engineInteraction.execute({
          type: 'grab_depth',
          deltaFactor: deltaPinch * THUMB_INDEX_DEPTH_SENSITIVITY,
          source: 'hand',
          timestampMs,
        });
      }

      const dRoll = normalizeAngleDelta(primary.wristRoll - this.prevWristRoll);
      const dPitch = normalizeAngleDelta(primary.wristPitch - this.prevWristPitch);
      this.prevWristRoll = primary.wristRoll;
      this.prevWristPitch = primary.wristPitch;

      const yawDelta =
        Math.abs(dRoll) > WRIST_DEADZONE_RAD
          ? -dRoll * WRIST_ROTATE_SENSITIVITY
          : 0;
      const pitchDelta =
        Math.abs(dPitch) > WRIST_DEADZONE_RAD
          ? dPitch * WRIST_ROTATE_SENSITIVITY
          : 0;

      if (yawDelta !== 0 || pitchDelta !== 0) {
        this.engineInteraction.execute({
          type: 'rotate_selected',
          deltaYaw: yawDelta,
          deltaPitch: pitchDelta,
          source: 'hand',
          timestampMs,
        });
      }

      this.state.lastCommandTimestampMs = timestampMs;
      return;
    }

    // 2. Global Two-Hand Explode gesture (works without selecting/grabbing any component)
    if (result.twoHand?.detected && timestampMs >= this.explodeCooldownUntilMs) {
      this.resetOpenPalmTracking();
      const dist = result.twoHand.handDistance;

      if (dist <= TWO_HAND_CLOSE_THRESHOLD) {
        if (
          this.twoHandCloseTimestampMs === -Infinity ||
          dist < this.twoHandCloseRefDist
        ) {
          this.twoHandCloseRefDist = dist;
        }
        this.twoHandCloseTimestampMs = timestampMs;
        this.twoHandExpandStartMs = 0;
      } else if (
        timestampMs - this.twoHandCloseTimestampMs <= TWO_HAND_EXPLODE_WINDOW_MS
      ) {
        const dtSec =
          this.prevTwoHandTimeMs > 0 && timestampMs > this.prevTwoHandTimeMs
            ? (timestampMs - this.prevTwoHandTimeMs) / 1000
            : 0;
        const speed = dtSec > 0 ? (dist - this.prevTwoHandDist) / dtSec : 0;
        const expansion = dist - this.twoHandCloseRefDist;

        if (expansion >= TWO_HAND_MIN_EXPANSION && speed >= TWO_HAND_MIN_SPEED) {
          if (this.twoHandExpandStartMs === 0) {
            this.twoHandExpandStartMs = timestampMs;
          }
          if (timestampMs - this.twoHandExpandStartMs >= TWO_HAND_HOLD_MS) {
            this.explodeCooldownUntilMs =
              timestampMs + TWO_HAND_EXPLODE_COOLDOWN_MS;
            this.resetTwoHandTracking();
            this.pinchPendingSinceMs = 0;
            this.state.lastCommandTimestampMs = timestampMs;
            this.engineInteraction.execute({
              type: 'switch_view',
              viewMode: 'exploded',
              timestampMs,
            });
            return;
          }
        } else if (speed < 0) {
          this.twoHandExpandStartMs = 0;
        }
      }

      this.prevTwoHandDist = dist;
      this.prevTwoHandTimeMs = timestampMs;
    } else {
      this.resetTwoHandTracking();
    }

    // 3. Whole-engine horizontal rotation via single genuinely open palm (no wrist roll/pitch)
    const isPinchPose =
      result.gesture === 'pinch' ||
      primary.pinchDistance < PINCH_ACTIVATE_DISTANCE;

    const allFingersExtended =
      primary.fingers.index &&
      primary.fingers.middle &&
      primary.fingers.ring &&
      primary.fingers.pinky;
    const isOpenPalmPose =
      result.handCount === 1 &&
      !isPinchPose &&
      primary.pinchDistance > PINCH_RELEASE_DISTANCE &&
      (result.gesture === 'open_palm' ||
        (allFingersExtended && primary.fingers.thumb && primary.handOpenness >= OPEN_PALM_MIN_OPENNESS));

    if (isOpenPalmPose && timestampMs >= this.releaseCooldownUntilMs) {
      const palmX = primary.palmCenter.x;

      if (!this.isOpenPalmActive) {
        this.isOpenPalmActive = true;
        this.openPalmStartX = palmX;
        this.openPalmStartEngineYaw = this.engineInteraction.getEngineYaw();
        this.openPalmCurrentYaw = this.openPalmStartEngineYaw;
      } else {
        const totalDisplacement = palmX - this.openPalmStartX;
        const effectiveDisplacement =
          Math.abs(totalDisplacement) > OPEN_PALM_DISPLACEMENT_DEADZONE
            ? totalDisplacement
            : 0;

        // Mirrored webcam: right-to-left increases raw palmX -> negative yaw (clockwise).
        // Left-to-right decreases raw palmX -> positive yaw (counterclockwise).
        const targetYaw =
          this.openPalmStartEngineYaw -
          effectiveDisplacement * OPEN_PALM_FULL_SWEEP_RAD;

        const diff = targetYaw - this.openPalmCurrentYaw;
        if (Math.abs(diff) > OPEN_PALM_CONVERGE_EPS_RAD) {
          this.openPalmCurrentYaw += diff * OPEN_PALM_INTERP_ALPHA;
          this.engineInteraction.setEngineHorizontalYaw(
            this.openPalmCurrentYaw,
            'hand',
          );
          this.state.lastCommandTimestampMs = timestampMs;
        }
      }

      this.pinchPendingSinceMs = 0;
      return;
    } else {
      this.resetOpenPalmTracking();
    }

    // 4. Hover targeting with pinch midpoint cursor when not pinching
    if (hasCursor && timestampMs >= this.releaseCooldownUntilMs) {
      this.engineInteraction.execute({
        type: 'hover_at',
        clientX: cursorClientX,
        clientY: cursorClientY,
        source: 'hand',
        timestampMs,
      });
    }

    // 5. Detect pinch activation with hysteresis + hold delay; only enter grab if raycast hits a component
    if (
      isPinchPose &&
      hasCursor &&
      timestampMs >= this.releaseCooldownUntilMs &&
      this.canTrigger('pinch', timestampMs)
    ) {
      if (this.pinchPendingSinceMs === 0) {
        this.pinchPendingSinceMs = timestampMs;
      }

      if (timestampMs - this.pinchPendingSinceMs >= PINCH_ACTIVATION_HOLD_MS) {
        this.pinchPendingSinceMs = 0;

        this.engineInteraction.execute({
          type: 'grab_start',
          clientX: cursorClientX,
          clientY: cursorClientY,
          source: 'hand',
          timestampMs,
        });

        if (this.engineInteraction.isGrabbing()) {
          this.state.isGrabbing = true;
          this.prevWristRoll = primary.wristRoll;
          this.prevWristPitch = primary.wristPitch;
          this.prevGrabPinchDistance = primary.pinchDistance;
          this.state.lastCommandTimestampMs = timestampMs;
        }
      }
    } else {
      this.pinchPendingSinceMs = 0;
    }
  }

  public reset(): void {
    if (this.state.isGrabbing) {
      this.engineInteraction.execute({
        type: 'grab_release',
        source: 'hand',
        timestampMs: this.state.lastCommandTimestampMs,
      });
    }
    this.state.isGrabbing = false;
    this.state.activeGesture = 'none';
    this.state.lastCommandTimestampMs = 0;
    this.pinchPendingSinceMs = 0;
    this.releaseCooldownUntilMs = 0;
    this.prevGrabPinchDistance = 0;
    this.explodeCooldownUntilMs = 0;
    this.resetTwoHandTracking();
    this.resetOpenPalmTracking();
  }

  private resetOpenPalmTracking(): void {
    this.isOpenPalmActive = false;
    this.openPalmStartX = 0;
    this.openPalmStartEngineYaw = 0;
    this.openPalmCurrentYaw = 0;
  }

  private resetTwoHandTracking(): void {
    this.twoHandCloseRefDist = 0;
    this.twoHandCloseTimestampMs = -Infinity;
    this.twoHandExpandStartMs = 0;
    this.prevTwoHandDist = 0;
    this.prevTwoHandTimeMs = 0;
  }

  private releaseActiveGrab(timestampMs: number): void {
    this.state.isGrabbing = false;
    this.pinchPendingSinceMs = 0;
    this.releaseCooldownUntilMs = timestampMs + RELEASE_COOLDOWN_MS;
    this.state.lastCommandTimestampMs = timestampMs;
    this.engineInteraction.execute({
      type: 'grab_release',
      source: 'hand',
      timestampMs,
    });
  }

  private canTrigger(gesture: GestureType, timestampMs: number): boolean {
    const cooldown = this.cooldownsMs[gesture] ?? 0;
    if (cooldown <= 0) {
      this.lastTriggerByGesture[gesture] = timestampMs;
      return true;
    }

    const previous = this.lastTriggerByGesture[gesture] ?? -Infinity;
    if (timestampMs - previous < cooldown) {
      return false;
    }

    this.lastTriggerByGesture[gesture] = timestampMs;
    return true;
  }
}
