import { HandLandmarker } from '@mediapipe/tasks-vision';
import type { HandTrackingResult } from './visionTypes';

interface HandColorPalette {
  line: string;
  pointFill: string;
  pointStroke: string;
}

const HAND_PALETTES: readonly [HandColorPalette, HandColorPalette] = [
  {
    line: 'rgba(56, 189, 248, 0.72)',
    pointFill: '#bae6fd',
    pointStroke: 'rgba(12, 74, 110, 0.9)',
  },
  {
    line: 'rgba(52, 211, 153, 0.72)',
    pointFill: '#a7f3d0',
    pointStroke: 'rgba(6, 78, 59, 0.9)',
  },
];

const HAND_CONNECTIONS = HandLandmarker.HAND_CONNECTIONS;
const MAX_OVERLAY_DPR = 1.5;

/**
 * Projects normalized MediaPipe video coordinates (0..1) into browser viewport
 * client coordinates matching `object-fit: cover` + `scaleX(-1)` mirroring.
 */
export function projectVideoPointToClient(
  normX: number,
  normY: number,
  video: HTMLVideoElement,
  viewportWidth: number,
  viewportHeight: number,
  out: { x: number; y: number },
): boolean {
  if (video.videoWidth === 0 || video.videoHeight === 0) {
    return false;
  }

  const coverScale = Math.max(
    viewportWidth / video.videoWidth,
    viewportHeight / video.videoHeight,
  );
  const renderedWidth = video.videoWidth * coverScale;
  const renderedHeight = video.videoHeight * coverScale;
  const offsetX = (viewportWidth - renderedWidth) / 2;
  const offsetY = (viewportHeight - renderedHeight) / 2;

  out.x = offsetX + (1 - normX) * renderedWidth;
  out.y = offsetY + normY * renderedHeight;
  return true;
}

/**
 * Resizes the overlay canvas to match CSS viewport dimensions with capped DPR.
 */
export function syncOverlayCanvasSize(
  canvas: HTMLCanvasElement,
  cssWidth: number,
  cssHeight: number,
): { width: number; height: number; dpr: number } {
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_OVERLAY_DPR);
  const safeWidth = Math.max(Math.round(cssWidth), 1);
  const safeHeight = Math.max(Math.round(cssHeight), 1);
  const targetWidth = Math.round(safeWidth * dpr);
  const targetHeight = Math.round(safeHeight * dpr);

  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
  }

  return { width: safeWidth, height: safeHeight, dpr };
}

/**
 * Draws 21 landmarks and official MediaPipe connections aligned with a
 * horizontally mirrored, object-fit: cover full-viewport video element.
 */
export function renderHandLandmarks(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  dpr: number,
  video: HTMLVideoElement,
  result: HandTrackingResult,
): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, canvasWidth, canvasHeight);

  if (
    result.hands.length === 0 ||
    video.videoWidth === 0 ||
    video.videoHeight === 0
  ) {
    return;
  }

  // Match CSS `object-fit: cover` + `transform: scaleX(-1)` exactly.
  const coverScale = Math.max(
    canvasWidth / video.videoWidth,
    canvasHeight / video.videoHeight,
  );
  const renderedWidth = video.videoWidth * coverScale;
  const renderedHeight = video.videoHeight * coverScale;
  const offsetX = (canvasWidth - renderedWidth) / 2;
  const offsetY = (canvasHeight - renderedHeight) / 2;

  for (let h = 0; h < result.hands.length; h += 1) {
    const hand = result.hands[h];
    const landmarks = hand.landmarks;
    const palette = HAND_PALETTES[h % HAND_PALETTES.length];

    // Draw official hand skeleton connections
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 1.75;
    ctx.lineCap = 'round';
    ctx.beginPath();

    for (let c = 0; c < HAND_CONNECTIONS.length; c += 1) {
      const conn = HAND_CONNECTIONS[c];
      const start = landmarks[conn.start];
      const end = landmarks[conn.end];
      if (!start || !end) {
        continue;
      }

      const x1 = offsetX + (1 - start.x) * renderedWidth;
      const y1 = offsetY + start.y * renderedHeight;
      const x2 = offsetX + (1 - end.x) * renderedWidth;
      const y2 = offsetY + end.y * renderedHeight;

      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
    }
    ctx.stroke();

    // Draw all 21 landmarks
    ctx.fillStyle = palette.pointFill;
    ctx.strokeStyle = palette.pointStroke;
    ctx.lineWidth = 1.25;

    for (let i = 0; i < landmarks.length; i += 1) {
      const lm = landmarks[i];
      const px = offsetX + (1 - lm.x) * renderedWidth;
      const py = offsetY + lm.y * renderedHeight;
      const radius = i === 0 || i === 4 || i === 8 || i === 12 || i === 16 || i === 20 ? 4 : 3;

      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Moderately enlarged pinch midpoint interaction cursor for the primary hand
    if (h === 0 && landmarks[4] && landmarks[8]) {
      const midX = offsetX + (1 - (landmarks[4].x + landmarks[8].x) * 0.5) * renderedWidth;
      const midY = offsetY + ((landmarks[4].y + landmarks[8].y) * 0.5) * renderedHeight;

      ctx.beginPath();
      ctx.arc(midX, midY, 14, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(midX, midY, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(224, 242, 254, 0.95)';
      ctx.fill();
    }
  }
}
