import type { EngineViewMode } from '../types/engine';
import type { GestureType } from '../vision/visionTypes';

export type InteractionSource = 'none' | 'mouse' | 'hand';

export type InteractionMode =
  | 'idle'
  | 'hover'
  | 'selected'
  | 'grabbing'
  | 'rotating'
  | 'rotating_engine'
  | 'zooming';

export interface InteractionStatusSnapshot {
  source: InteractionSource;
  mode: InteractionMode;
  hoveredComponent: string | null;
  selectedComponent: string | null;
  isOverDustbin: boolean;
}

export type EngineInteractionCommandType =
  | 'hover_at'
  | 'select_at'
  | 'grab_start'
  | 'grab_move'
  | 'grab_depth'
  | 'grab_release'
  | 'rotate_selected'
  | 'rotate_engine_horizontal'
  | 'zoom'
  | 'clear_selection'
  | 'switch_view';

export type EngineInteractionCommand =
  | {
      type: 'hover_at';
      clientX: number;
      clientY: number;
      source: InteractionSource;
      timestampMs: number;
    }
  | {
      type: 'select_at';
      clientX: number;
      clientY: number;
      source: InteractionSource;
      timestampMs: number;
    }
  | {
      type: 'grab_start';
      clientX: number;
      clientY: number;
      source: InteractionSource;
      timestampMs: number;
    }
  | {
      type: 'grab_move';
      clientX: number;
      clientY: number;
      source: InteractionSource;
      timestampMs: number;
    }
  | {
      type: 'grab_depth';
      deltaFactor: number;
      source: InteractionSource;
      timestampMs: number;
    }
  | {
      type: 'grab_release';
      source: InteractionSource;
      timestampMs: number;
    }
  | {
      type: 'rotate_selected';
      deltaYaw: number;
      deltaPitch: number;
      source: InteractionSource;
      timestampMs: number;
    }
  | {
      type: 'rotate_engine_horizontal';
      deltaYaw: number;
      source: InteractionSource;
      timestampMs: number;
    }
  | {
      type: 'zoom';
      delta: number;
      source: InteractionSource;
      timestampMs: number;
    }
  | {
      type: 'clear_selection';
      source: InteractionSource;
      timestampMs: number;
    }
  | {
      type: 'switch_view';
      viewMode: EngineViewMode;
      timestampMs: number;
    };

export type GestureCooldownConfig = Partial<Record<GestureType, number>>;

export interface InteractionState {
  isGrabbing: boolean;
  activeGesture: GestureType;
  lastCommandTimestampMs: number;
}
