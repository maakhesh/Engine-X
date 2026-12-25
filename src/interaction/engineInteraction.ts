import * as THREE from 'three';
import type { EngineViewMode, SceneContext } from '../types/engine';
import type {
  EngineInteractionCommand,
  InteractionMode,
  InteractionSource,
  InteractionStatusSnapshot,
} from './interactionTypes';

export interface EngineInteractionHooks {
  onSwitchView?: (mode: EngineViewMode) => void;
  onStatusChange?: (snapshot: InteractionStatusSnapshot) => void;
}

interface OriginalEmissiveState {
  emissive: THREE.Color;
  emissiveIntensity: number;
}

const HOVER_EMISSIVE = new THREE.Color(0x2a5a9e);
const SELECTED_EMISSIVE = new THREE.Color(0x3b82f6);
const GRABBED_EMISSIVE = new THREE.Color(0x60a5fa);

const HOVER_INTENSITY = 0.24;
const SELECTED_INTENSITY = 0.38;
const GRABBED_INTENSITY = 0.56;

const HAND_MOVE_SMOOTHING = 0.36;
const MOUSE_MOVE_SMOOTHING = 0.85;
const DEPTH_SMOOTHING = 0.42;
const DUSTBIN_HIT_PADDING_PX = 8;

// Tight pixel-offset ring used only when exact center raycast misses small components
const SMALL_PART_SAMPLE_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [10, 0],
  [-10, 0],
  [0, 10],
  [0, -10],
  [14, 14],
  [-14, 14],
  [14, -14],
  [-14, -14],
];

/**
 * Shared 3D object selection, raycasting, highlighting, translation, rotation,
 * and camera zoom layer used by both mouse/trackpad and hand-gesture inputs.
 */
export class EngineInteraction {
  private sceneContext: SceneContext | null = null;
  private modelRoot: THREE.Object3D | null = null;
  private engineWrapper: THREE.Object3D | null = null;
  private dustbinElement: HTMLElement | null = null;
  private hooks: EngineInteractionHooks;

  private hoveredMesh: THREE.Mesh | null = null;
  private selectedMesh: THREE.Mesh | null = null;
  private grabbedMesh: THREE.Mesh | null = null;
  private isRotatingSelected = false;
  private isOverDustbin = false;

  private activeSource: InteractionSource = 'none';
  private activeMode: InteractionMode = 'idle';

  private readonly raycaster = new THREE.Raycaster();
  private readonly ndcPointer = new THREE.Vector2();
  private readonly dragPlane = new THREE.Plane();
  private readonly planeNormal = new THREE.Vector3();
  private readonly planeHit = new THREE.Vector3();
  private readonly grabOffsetWorld = new THREE.Vector3();
  private readonly targetWorldPos = new THREE.Vector3();
  private readonly currentWorldPos = new THREE.Vector3();
  private readonly smoothedWorldPos = new THREE.Vector3();
  private readonly localPos = new THREE.Vector3();
  private readonly depthRayDir = new THREE.Vector3();
  private readonly planeAnchorWorld = new THREE.Vector3();
  private readonly grabPivotWorld = new THREE.Vector3();
  private readonly tempBox = new THREE.Box3();
  private readonly tempPivot = new THREE.Vector3();
  private minGrabDepth = 0.5;
  private maxGrabDepth = 10000;

  private readonly cameraRight = new THREE.Vector3();
  private readonly cameraUp = new THREE.Vector3();
  private readonly deltaQuatYaw = new THREE.Quaternion();
  private readonly deltaQuatPitch = new THREE.Quaternion();
  private readonly parentWorldQuat = new THREE.Quaternion();
  private readonly parentWorldQuatInv = new THREE.Quaternion();
  private readonly meshWorldQuat = new THREE.Quaternion();

  private readonly originalEmissiveMap = new WeakMap<
    THREE.MeshStandardMaterial,
    OriginalEmissiveState
  >();

  private lastEmittedKey = '';

  constructor(hooks: EngineInteractionHooks = {}) {
    this.hooks = hooks;
  }

  public bindSceneContext(
    context: SceneContext | null,
    modelRoot: THREE.Object3D | null = null,
    engineWrapper: THREE.Object3D | null = null,
  ): void {
    this.resetInteractionState();
    this.sceneContext = context;
    this.modelRoot = modelRoot;
    this.engineWrapper = engineWrapper;
    this.emitStatus();
  }

  public setDustbinElement(element: HTMLElement | null): void {
    this.dustbinElement = element;
    if (!element && this.isOverDustbin) {
      this.isOverDustbin = false;
      this.emitStatus();
    }
  }

  public updateHooks(hooks: EngineInteractionHooks): void {
    this.hooks = hooks;
  }

  public hasSelection(): boolean {
    return this.selectedMesh !== null;
  }

  public isGrabbing(): boolean {
    return this.grabbedMesh !== null;
  }

  public raycastAtClientPoint(
    clientX: number,
    clientY: number,
  ): THREE.Intersection<THREE.Mesh> | null {
    if (!this.sceneContext || !this.modelRoot) {
      return null;
    }

    const dom = this.sceneContext.renderer.domElement;
    const rect = dom.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return null;
    }

    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;

    if (ndcX < -1 || ndcX > 1 || ndcY < -1 || ndcY > 1) {
      return null;
    }

    const exactHit = this.castSingleRay(ndcX, ndcY);
    if (exactHit) {
      return exactHit;
    }

    // Fallback: tight pixel tolerance for small engine components
    let bestHit: THREE.Intersection<THREE.Mesh> | null = null;
    for (let i = 0; i < SMALL_PART_SAMPLE_OFFSETS.length; i += 1) {
      const [ox, oy] = SMALL_PART_SAMPLE_OFFSETS[i];
      const sampleNdcX = ((clientX + ox - rect.left) / rect.width) * 2 - 1;
      const sampleNdcY = -((clientY + oy - rect.top) / rect.height) * 2 + 1;
      if (sampleNdcX < -1 || sampleNdcX > 1 || sampleNdcY < -1 || sampleNdcY > 1) {
        continue;
      }
      const hit = this.castSingleRay(sampleNdcX, sampleNdcY);
      if (hit && (!bestHit || hit.distance < bestHit.distance)) {
        bestHit = hit;
      }
    }

    return bestHit;
  }

  private castSingleRay(
    ndcX: number,
    ndcY: number,
  ): THREE.Intersection<THREE.Mesh> | null {
    if (!this.sceneContext || !this.modelRoot) {
      return null;
    }

    this.ndcPointer.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.ndcPointer, this.sceneContext.camera);

    const hits = this.raycaster.intersectObject(this.modelRoot, true);
    for (let i = 0; i < hits.length; i += 1) {
      const hit = hits[i];
      if (hit.object instanceof THREE.Mesh) {
        return hit as THREE.Intersection<THREE.Mesh>;
      }
    }

    return null;
  }

  public hoverAtClientPoint(
    clientX: number,
    clientY: number,
    source: InteractionSource,
  ): THREE.Mesh | null {
    if (this.grabbedMesh || this.isRotatingSelected) {
      return this.grabbedMesh ?? this.selectedMesh;
    }

    const hit = this.raycastAtClientPoint(clientX, clientY);
    const nextHover = hit ? hit.object : null;

    if (nextHover !== this.hoveredMesh) {
      const prevHover = this.hoveredMesh;
      this.hoveredMesh = nextHover;
      if (prevHover) {
        this.refreshMeshHighlight(prevHover);
      }
      if (nextHover) {
        this.refreshMeshHighlight(nextHover);
      }
      this.sceneContext?.requestRender();
    }

    this.activeSource = nextHover || this.selectedMesh ? source : 'none';
    this.activeMode = nextHover
      ? 'hover'
      : this.selectedMesh
        ? 'selected'
        : 'idle';
    this.emitStatus();

    return nextHover;
  }

  public selectAtClientPoint(
    clientX: number,
    clientY: number,
    source: InteractionSource,
  ): THREE.Mesh | null {
    const hit = this.raycastAtClientPoint(clientX, clientY);
    if (!hit) {
      this.clearSelection(source);
      return null;
    }

    this.setSelectedMesh(hit.object, source);
    return hit.object;
  }

  public startGrab(
    clientX: number,
    clientY: number,
    source: InteractionSource,
  ): boolean {
    if (!this.sceneContext || !this.modelRoot) {
      return false;
    }

    const hit = this.raycastAtClientPoint(clientX, clientY);
    if (!hit) {
      this.clearSelection(source);
      return false;
    }

    const target = hit.object;
    this.setSelectedMesh(target, source);
    this.grabbedMesh = target;
    this.isRotatingSelected = false;

    // Build a camera-facing drag plane passing through the exact hit point.
    this.sceneContext.camera.getWorldDirection(this.planeNormal);
    this.dragPlane.setFromNormalAndCoplanarPoint(this.planeNormal, hit.point);
    this.planeAnchorWorld.copy(hit.point);
    this.grabPivotWorld.copy(hit.point);

    const { controls } = this.sceneContext;
    const baseDist = Math.max(
      this.sceneContext.camera.position.distanceTo(controls.target),
      1,
    );
    this.minGrabDepth = Math.max(this.sceneContext.camera.near * 4, baseDist * 0.18);
    this.maxGrabDepth = Math.max(this.minGrabDepth + 1, baseDist * 3.2);

    target.updateMatrixWorld(true);
    target.getWorldPosition(this.currentWorldPos);
    this.grabOffsetWorld.copy(this.currentWorldPos).sub(hit.point);
    this.smoothedWorldPos.copy(this.currentWorldPos);

    this.activeSource = source;
    this.activeMode = 'grabbing';
    this.refreshMeshHighlight(target);
    this.sceneContext.requestRender();
    this.emitStatus();
    return true;
  }

  public startRotateSelected(source: InteractionSource): boolean {
    if (!this.selectedMesh || !this.sceneContext) {
      return false;
    }

    this.isRotatingSelected = true;
    this.activeSource = source;
    this.activeMode = 'rotating';
    this.refreshMeshHighlight(this.selectedMesh);
    this.sceneContext.requestRender();
    this.emitStatus();
    return true;
  }

  public moveGrab(
    clientX: number,
    clientY: number,
    source: InteractionSource,
  ): void {
    if (!this.sceneContext || !this.grabbedMesh) {
      return;
    }

    const dom = this.sceneContext.renderer.domElement;
    const rect = dom.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }

    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.ndcPointer.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.ndcPointer, this.sceneContext.camera);

    if (!this.raycaster.ray.intersectPlane(this.dragPlane, this.planeHit)) {
      return;
    }

    this.targetWorldPos.copy(this.planeHit).add(this.grabOffsetWorld);
    this.planeAnchorWorld.copy(this.planeHit);
    this.grabPivotWorld.copy(this.planeHit);
    const alpha =
      source === 'hand' ? HAND_MOVE_SMOOTHING : MOUSE_MOVE_SMOOTHING;
    this.smoothedWorldPos.lerp(this.targetWorldPos, alpha);

    this.localPos.copy(this.smoothedWorldPos);
    if (this.grabbedMesh.parent) {
      this.grabbedMesh.parent.updateMatrixWorld(true);
      this.grabbedMesh.parent.worldToLocal(this.localPos);
    }

    this.grabbedMesh.position.copy(this.localPos);
    this.grabbedMesh.updateMatrixWorld(true);
    this.isOverDustbin = this.isPointOverDustbin(clientX, clientY);
    this.activeSource = source;
    this.activeMode = 'grabbing';
    this.sceneContext.requestRender();
    this.emitStatus();
  }

  /**
   * Moves only the actively grabbed component closer to (deltaFactor > 0)
   * or farther from (deltaFactor < 0) the camera while preserving its screen position.
   */
  public moveGrabDepth(deltaFactor: number, source: InteractionSource): void {
    if (!this.sceneContext || !this.grabbedMesh || Math.abs(deltaFactor) < 1e-5) {
      return;
    }

    const camera = this.sceneContext.camera;
    this.depthRayDir.copy(this.planeAnchorWorld).sub(camera.position);
    const currentDepth = this.depthRayDir.length();
    if (currentDepth < 1e-5) {
      return;
    }
    this.depthRayDir.divideScalar(currentDepth);

    // Positive deltaFactor (hand opening) -> reduce depth (bring closer to camera)
    const scale = Math.exp(-deltaFactor);
    const nextDepth = THREE.MathUtils.clamp(
      currentDepth * scale,
      this.minGrabDepth,
      this.maxGrabDepth,
    );

    this.planeAnchorWorld
      .copy(camera.position)
      .addScaledVector(this.depthRayDir, nextDepth);
    this.grabPivotWorld.copy(this.planeAnchorWorld);

    camera.getWorldDirection(this.planeNormal);
    this.dragPlane.setFromNormalAndCoplanarPoint(
      this.planeNormal,
      this.planeAnchorWorld,
    );

    this.targetWorldPos.copy(this.planeAnchorWorld).add(this.grabOffsetWorld);
    this.smoothedWorldPos.lerp(this.targetWorldPos, DEPTH_SMOOTHING);

    this.localPos.copy(this.smoothedWorldPos);
    if (this.grabbedMesh.parent) {
      this.grabbedMesh.parent.updateMatrixWorld(true);
      this.grabbedMesh.parent.worldToLocal(this.localPos);
    }

    this.grabbedMesh.position.copy(this.localPos);
    this.grabbedMesh.updateMatrixWorld(true);
    this.activeSource = source;
    this.activeMode = 'grabbing';
    this.sceneContext.requestRender();
    this.emitStatus();
  }

  public rotateSelectedDelta(
    deltaYaw: number,
    deltaPitch: number,
    source: InteractionSource,
  ): void {
    const target = this.grabbedMesh ?? this.selectedMesh;
    if (!this.sceneContext || !target) {
      return;
    }

    if (Math.abs(deltaYaw) < 1e-6 && Math.abs(deltaPitch) < 1e-6) {
      return;
    }

    const camera = this.sceneContext.camera;
    camera.updateMatrixWorld(true);
    this.cameraRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    this.cameraUp.setFromMatrixColumn(camera.matrixWorld, 1).normalize();

    this.deltaQuatYaw.setFromAxisAngle(this.cameraUp, deltaYaw);
    this.deltaQuatPitch.setFromAxisAngle(this.cameraRight, deltaPitch);

    target.updateMatrixWorld(true);
    target.getWorldQuaternion(this.meshWorldQuat);
    this.meshWorldQuat.premultiply(this.deltaQuatYaw);
    this.meshWorldQuat.premultiply(this.deltaQuatPitch);

    if (this.grabbedMesh === target) {
      // Rotate grabOffsetWorld around the exact pinch/grab point so it stays pinned to the hand
      this.grabOffsetWorld.applyQuaternion(this.deltaQuatYaw);
      this.grabOffsetWorld.applyQuaternion(this.deltaQuatPitch);
      this.smoothedWorldPos.copy(this.grabPivotWorld).add(this.grabOffsetWorld);
      this.localPos.copy(this.smoothedWorldPos);
    } else {
      // Shift+drag without active grab: rotate around the component's own bounding-box center
      this.tempBox.setFromObject(target);
      this.tempBox.getCenter(this.tempPivot);
      target.getWorldPosition(this.currentWorldPos);
      this.currentWorldPos.sub(this.tempPivot);
      this.currentWorldPos.applyQuaternion(this.deltaQuatYaw);
      this.currentWorldPos.applyQuaternion(this.deltaQuatPitch);
      this.currentWorldPos.add(this.tempPivot);
      this.localPos.copy(this.currentWorldPos);
    }

    if (target.parent) {
      target.parent.updateMatrixWorld(true);
      target.parent.worldToLocal(this.localPos);
      target.parent.getWorldQuaternion(this.parentWorldQuat);
      this.parentWorldQuatInv.copy(this.parentWorldQuat).invert();
      target.quaternion.copy(this.parentWorldQuatInv).multiply(this.meshWorldQuat);
    } else {
      target.quaternion.copy(this.meshWorldQuat);
    }

    target.position.copy(this.localPos);
    target.quaternion.normalize();
    target.updateMatrixWorld(true);

    this.activeSource = source;
    this.activeMode = this.grabbedMesh ? 'grabbing' : 'rotating';
    this.sceneContext.requestRender();
    this.emitStatus();
  }

  public releaseGrab(source: InteractionSource): void {
    const released = this.grabbedMesh;
    const prevHover = this.hoveredMesh;
    const prevSelected = this.selectedMesh;
    const shouldDelete = this.isOverDustbin && released !== null;

    this.grabbedMesh = null;
    this.isRotatingSelected = false;
    this.hoveredMesh = null;
    this.isOverDustbin = false;

    if (shouldDelete && released) {
      this.removeComponentForSession(released);
      this.selectedMesh = null;
      this.activeSource = source;
      this.activeMode = 'idle';
      this.sceneContext?.requestRender();
      this.emitStatus();
      return;
    }

    // Hand release clears selection completely so the next pinch starts fresh
    if (source === 'hand') {
      this.selectedMesh = null;
    }

    if (released) {
      this.refreshMeshHighlight(released);
    }
    if (prevHover && prevHover !== released) {
      this.refreshMeshHighlight(prevHover);
    }
    if (prevSelected && prevSelected !== released && prevSelected !== prevHover) {
      this.refreshMeshHighlight(prevSelected);
    }

    this.activeSource = this.selectedMesh ? source : 'none';
    this.activeMode = this.selectedMesh ? 'selected' : 'idle';
    this.sceneContext?.requestRender();
    this.emitStatus();
  }

  public getEngineYaw(): number {
    const target = this.engineWrapper ?? this.modelRoot;
    return target ? target.rotation.y : 0;
  }

  public setEngineHorizontalYaw(
    yawRadians: number,
    source: InteractionSource,
  ): void {
    const target = this.engineWrapper ?? this.modelRoot;
    if (!this.sceneContext || !target) {
      return;
    }

    if (Math.abs(target.rotation.y - yawRadians) < 1e-5) {
      return;
    }

    target.rotation.y = yawRadians;
    target.updateMatrixWorld(true);
    this.activeSource = source;
    this.activeMode = 'rotating_engine';
    this.sceneContext.requestRender();
    this.emitStatus();
  }

  /**
   * Rotates the complete engine assembly horizontally around its central Y pivot
   * without altering relative component positions or the GLB hierarchy.
   */
  public rotateEngineHorizontal(
    deltaYaw: number,
    source: InteractionSource,
  ): void {
    const target = this.engineWrapper ?? this.modelRoot;
    if (!this.sceneContext || !target || Math.abs(deltaYaw) < 1e-6) {
      return;
    }

    this.setEngineHorizontalYaw(target.rotation.y + deltaYaw, source);
  }

  public clearSelection(source: InteractionSource = 'none'): void {
    const prevSelected = this.selectedMesh;
    const prevHover = this.hoveredMesh;

    this.grabbedMesh = null;
    this.isRotatingSelected = false;
    this.selectedMesh = null;
    this.hoveredMesh = null;

    if (prevSelected) {
      this.refreshMeshHighlight(prevSelected);
    }
    if (prevHover && prevHover !== prevSelected) {
      this.refreshMeshHighlight(prevHover);
    }

    this.activeSource = source === 'none' ? 'none' : source;
    this.activeMode = 'idle';
    this.sceneContext?.requestRender();
    this.emitStatus();
  }

  public zoomCamera(delta: number, source: InteractionSource): void {
    if (!this.sceneContext || Math.abs(delta) < 1e-6) {
      return;
    }

    const { camera, controls } = this.sceneContext;
    const offset = this.targetWorldPos.copy(camera.position).sub(controls.target);
    const currentDist = offset.length();
    if (currentDist < 1e-5) {
      return;
    }

    // Positive delta = zoom in (decrease distance), negative = zoom out
    const scale = Math.exp(-delta);
    const minDistance = Math.max(controls.minDistance || 0.05, 0.05);
    const maxDistance = Math.max(controls.maxDistance || 100000, minDistance + 1);
    const nextDist = THREE.MathUtils.clamp(
      currentDist * scale,
      minDistance,
      maxDistance,
    );

    offset.setLength(nextDist);
    camera.position.copy(controls.target).add(offset);
    controls.update();

    this.activeSource = source;
    this.activeMode = 'zooming';
    this.sceneContext.requestRender();
    this.emitStatus();
  }

  public execute(command: EngineInteractionCommand): void {
    switch (command.type) {
      case 'switch_view':
        this.hooks.onSwitchView?.(command.viewMode);
        break;
      case 'hover_at':
        this.hoverAtClientPoint(command.clientX, command.clientY, command.source);
        break;
      case 'select_at':
        this.selectAtClientPoint(command.clientX, command.clientY, command.source);
        break;
      case 'grab_start':
        this.startGrab(command.clientX, command.clientY, command.source);
        break;
      case 'grab_move':
        this.moveGrab(command.clientX, command.clientY, command.source);
        break;
      case 'grab_depth':
        this.moveGrabDepth(command.deltaFactor, command.source);
        break;
      case 'grab_release':
        this.releaseGrab(command.source);
        break;
      case 'rotate_selected':
        this.rotateSelectedDelta(command.deltaYaw, command.deltaPitch, command.source);
        break;
      case 'rotate_engine_horizontal':
        this.rotateEngineHorizontal(command.deltaYaw, command.source);
        break;
      case 'zoom':
        this.zoomCamera(command.delta, command.source);
        break;
      case 'clear_selection':
        this.clearSelection(command.source);
        break;
    }
  }

  private setSelectedMesh(mesh: THREE.Mesh, source: InteractionSource): void {
    if (this.selectedMesh === mesh) {
      this.activeSource = source;
      this.activeMode = 'selected';
      this.emitStatus();
      return;
    }

    const prev = this.selectedMesh;
    this.selectedMesh = mesh;
    if (prev) {
      this.refreshMeshHighlight(prev);
    }
    this.refreshMeshHighlight(mesh);

    this.activeSource = source;
    this.activeMode = 'selected';
    this.sceneContext?.requestRender();
    this.emitStatus();
  }

  private refreshMeshHighlight(mesh: THREE.Mesh): void {
    const materials = Array.isArray(mesh.material)
      ? mesh.material
      : [mesh.material];

    let targetColor: THREE.Color | null = null;
    let targetIntensity = 0;

    if (this.grabbedMesh === mesh || (this.isRotatingSelected && this.selectedMesh === mesh)) {
      targetColor = GRABBED_EMISSIVE;
      targetIntensity = GRABBED_INTENSITY;
    } else if (this.selectedMesh === mesh) {
      targetColor = SELECTED_EMISSIVE;
      targetIntensity = SELECTED_INTENSITY;
    } else if (this.hoveredMesh === mesh) {
      targetColor = HOVER_EMISSIVE;
      targetIntensity = HOVER_INTENSITY;
    }

    for (let i = 0; i < materials.length; i += 1) {
      const mat = materials[i];
      if (!(mat instanceof THREE.MeshStandardMaterial)) {
        continue;
      }

      let original = this.originalEmissiveMap.get(mat);
      if (!original) {
        original = {
          emissive: mat.emissive.clone(),
          emissiveIntensity: mat.emissiveIntensity,
        };
        this.originalEmissiveMap.set(mat, original);
      }

      if (targetColor) {
        mat.emissive.copy(targetColor);
        mat.emissiveIntensity = targetIntensity;
      } else {
        mat.emissive.copy(original.emissive);
        mat.emissiveIntensity = original.emissiveIntensity;
      }
    }
  }

  private isPointOverDustbin(clientX: number, clientY: number): boolean {
    if (!this.dustbinElement) {
      return false;
    }
    const rect = this.dustbinElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return false;
    }
    return (
      clientX >= rect.left - DUSTBIN_HIT_PADDING_PX &&
      clientX <= rect.right + DUSTBIN_HIT_PADDING_PX &&
      clientY >= rect.top - DUSTBIN_HIT_PADDING_PX &&
      clientY <= rect.bottom + DUSTBIN_HIT_PADDING_PX
    );
  }

  private removeComponentForSession(mesh: THREE.Mesh): void {
    const parent = mesh.parent;
    if (parent) {
      // Preserve any child components by re-attaching them to the parent before removal
      while (mesh.children.length > 0) {
        parent.attach(mesh.children[0]);
      }
      parent.remove(mesh);
    }

    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const materials = Array.isArray(mesh.material)
      ? mesh.material
      : [mesh.material];
    for (let i = 0; i < materials.length; i += 1) {
      materials[i]?.dispose();
    }
  }

  private resetInteractionState(): void {
    const toClear = [this.grabbedMesh, this.selectedMesh, this.hoveredMesh];
    this.grabbedMesh = null;
    this.selectedMesh = null;
    this.hoveredMesh = null;
    this.isRotatingSelected = false;
    this.isOverDustbin = false;
    this.activeSource = 'none';
    this.activeMode = 'idle';

    for (const mesh of toClear) {
      if (mesh) {
        this.refreshMeshHighlight(mesh);
      }
    }
  }

  private emitStatus(): void {
    const hoveredName = this.hoveredMesh
      ? this.hoveredMesh.name || '(unnamed)'
      : null;
    const selectedName = this.selectedMesh
      ? this.selectedMesh.name || '(unnamed)'
      : null;

    const key = `${this.activeSource}|${this.activeMode}|${hoveredName ?? ''}|${selectedName ?? ''}|${this.isOverDustbin}`;
    if (key === this.lastEmittedKey) {
      return;
    }
    this.lastEmittedKey = key;

    this.hooks.onStatusChange?.({
      source: this.activeSource,
      mode: this.activeMode,
      hoveredComponent: hoveredName,
      selectedComponent: selectedName,
      isOverDustbin: this.isOverDustbin,
    });
  }
}
