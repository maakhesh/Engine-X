import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { LoadedEngine, LoadProgress } from '../types/engine';
import { applyIndustrialMaterials } from './applyIndustrialMaterials';
import { inspectModel } from './inspectModel';

export const DEFAULT_MODEL_URL = `${import.meta.env.BASE_URL}models/Engine-X-assembled.glb`;

function toDisplayModelPath(url: string): string {
  const cleanUrl = url.split('?')[0];
  const modelsIndex = cleanUrl.indexOf('models/');
  if (modelsIndex !== -1) {
    return `public/${cleanUrl.slice(modelsIndex)}`;
  }
  return cleanUrl;
}

export class ModelLoadError extends Error {
  public readonly detail: string;

  constructor(message: string, detail: string) {
    super(message);
    this.name = 'ModelLoadError';
    this.detail = detail;
  }
}

interface LoadEngineModelOptions {
  url: string;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  signal: AbortSignal;
  onProgress?: (progress: LoadProgress) => void;
}

/**
 * Checks whether the model endpoint exists and is not an SPA HTML fallback.
 */
async function verifyModelEndpoint(url: string, signal: AbortSignal): Promise<void> {
  let response: Response;
  try {
    response = await fetch(url, { method: 'HEAD', signal });
  } catch (error) {
    if (signal.aborted) {
      throw error;
    }
    // Proceed to GLTFLoader so it can surface the canonical load failure if HEAD is blocked.
    return;
  }

  if (response.status === 405) {
    return;
  }

  if (!response.ok) {
    const displayPath = toDisplayModelPath(url);
    throw new ModelLoadError(
      'Engine model file not found.',
      `Place the Engine-X GLB file at ${displayPath} and reload the page (HTTP ${response.status}).`,
    );
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.toLowerCase().includes('text/html')) {
    const displayPath = toDisplayModelPath(url);
    throw new ModelLoadError(
      'Engine model file not found.',
      `The server returned an HTML page instead of a GLB file. Place your model at ${displayPath} and reload.`,
    );
  }
}

function frameCameraToObject(
  size: THREE.Vector3,
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
): { position: THREE.Vector3; target: THREE.Vector3 } {
  const maxDimension = Math.max(size.x, size.y, size.z, 0.001);
  const boundingSphereRadius = Math.max(size.length() / 2, 0.001);

  const verticalFov = THREE.MathUtils.degToRad(camera.fov);
  const aspect = Math.max(camera.aspect, 0.1);
  const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * aspect);

  const distanceForHeight = boundingSphereRadius / Math.sin(verticalFov / 2);
  const distanceForWidth = boundingSphereRadius / Math.sin(horizontalFov / 2);
  const distance = Math.max(distanceForHeight, distanceForWidth) * 1.15;

  const viewDirection = new THREE.Vector3(1, 0.45, 1.25).normalize();
  const target = new THREE.Vector3(0, 0, 0);
  const position = viewDirection.multiplyScalar(distance);

  camera.near = Math.max(maxDimension / 500, 0.01);
  camera.far = Math.max(distance * 10, maxDimension * 100, 1000);
  camera.position.copy(position);
  camera.updateProjectionMatrix();

  controls.target.copy(target);
  controls.minDistance = Math.max(maxDimension * 0.25, 0.05);
  controls.maxDistance = Math.max(distance * 4, maxDimension * 10);
  controls.update();

  return { position, target };
}

function formatLoadError(error: unknown, url: string): ModelLoadError {
  if (error instanceof ModelLoadError) {
    return error;
  }

  const displayPath = toDisplayModelPath(url);
  const rawMessage = error instanceof Error ? error.message : String(error);
  const lower = rawMessage.toLowerCase();

  if (lower.includes('unexpected token') || lower.includes('invalid') || lower.includes('magic')) {
    return new ModelLoadError(
      'Unable to parse the GLB model file.',
      `Confirm that ${displayPath} is a valid binary glTF (.glb) file and not an HTML error page.`,
    );
  }

  if (lower.includes('404') || lower.includes('not found')) {
    return new ModelLoadError(
      'Engine model file not found.',
      `Place the Engine-X GLB file at ${displayPath} and reload the page.`,
    );
  }

  return new ModelLoadError(
    'Failed to load the 3D engine model.',
    rawMessage || `Verify that ${displayPath} exists and is readable.`,
  );
}

/**
 * Releases GPU geometries, materials, and texture maps belonging to an Object3D subtree.
 */
export function disposeObject3D(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) {
      return;
    }

    if (object.geometry) {
      geometries.add(object.geometry);
    }

    const materialList = Array.isArray(object.material)
      ? object.material
      : [object.material];

    for (const material of materialList) {
      if (!material) {
        continue;
      }
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) {
          textures.add(value);
        }
      }
    }
  });

  for (const texture of textures) {
    texture.dispose();
  }
  for (const material of materials) {
    material.dispose();
  }
  for (const geometry of geometries) {
    geometry.dispose();
  }
}

/**
 * Loads the GLB engine model, centers it via a wrapper group without altering
 * the original hierarchy/meshes/materials, frames the camera, and logs inspection data.
 */
export async function loadEngineModel({
  url,
  camera,
  controls,
  signal,
  onProgress,
}: LoadEngineModelOptions): Promise<LoadedEngine> {
  await verifyModelEndpoint(url, signal);

  if (signal.aborted) {
    throw new DOMException('Model load aborted.', 'AbortError');
  }

  const loader = new GLTFLoader();

  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    loader.load(
      url,
      (loaded) => resolve(loaded),
      (event) => {
        if (signal.aborted || !onProgress) {
          return;
        }
        const totalBytes = event.total;
        const loadedBytes = event.loaded;
        const percent =
          event.lengthComputable && totalBytes > 0
            ? Math.min(100, Math.round((loadedBytes / totalBytes) * 100))
            : null;
        onProgress({ loadedBytes, totalBytes, percent });
      },
      (error) => reject(formatLoadError(error, url)),
    );
  });

  const model = gltf.scene;

  if (signal.aborted) {
    disposeObject3D(model);
    throw new DOMException('Model load aborted.', 'AbortError');
  }

  // Apply muted industrial metallic materials if the GLB uses default bright white materials.
  applyIndustrialMaterials(model);

  // Compute world bounds while keeping all internal objects, transforms, and hierarchy untouched.
  model.updateMatrixWorld(true);
  const boundingBox = new THREE.Box3().setFromObject(model);
  const size = boundingBox.isEmpty()
    ? new THREE.Vector3(1, 1, 1)
    : boundingBox.getSize(new THREE.Vector3());
  const center = boundingBox.isEmpty()
    ? new THREE.Vector3(0, 0, 0)
    : boundingBox.getCenter(new THREE.Vector3());

  // Use an outer wrapper to center the model at world origin without modifying model nodes.
  const wrapper = new THREE.Group();
  wrapper.name = 'EngineExplorerModelWrapper';
  wrapper.add(model);
  wrapper.position.set(-center.x, -center.y, -center.z);
  wrapper.updateMatrixWorld(true);

  const { position, target } = frameCameraToObject(size, camera, controls);
  const summary = inspectModel(model, url, size);

  return {
    wrapper,
    model,
    summary,
    size,
    initialCameraPosition: position,
    initialTarget: target,
  };
}
