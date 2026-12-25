import type * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export type LoadStatus = 'idle' | 'loading' | 'loaded' | 'error';

export type EngineViewMode = 'assembled' | 'exploded';

export interface EngineViewConfig {
  id: EngineViewMode;
  label: string;
  modelUrl: string;
  displayPath: string;
}

export interface LoadProgress {
  loadedBytes: number;
  totalBytes: number;
  percent: number | null;
}

export interface ModelDimensions {
  x: number;
  y: number;
  z: number;
}

export interface ModelSummary {
  modelUrl: string;
  totalObjects: number;
  meshCount: number;
  groupCount: number;
  uniqueMaterialCount: number;
  dimensions: ModelDimensions;
}

export interface ViewerState {
  status: LoadStatus;
  progress: LoadProgress | null;
  summary: ModelSummary | null;
  errorMessage: string | null;
  errorDetail: string | null;
}

export interface LoadedEngine {
  wrapper: THREE.Group;
  model: THREE.Group;
  summary: ModelSummary;
  size: THREE.Vector3;
  initialCameraPosition: THREE.Vector3;
  initialTarget: THREE.Vector3;
}

export interface SceneContext {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
  updateGridForSize: (size: THREE.Vector3) => void;
  setGridVisible: (visible: boolean) => void;
  resize: (width: number, height: number) => void;
  requestRender: () => void;
  dispose: () => void;
}
