import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { SceneContext } from '../types/engine';
import { createFloorGrid } from './createFloorGrid';

const MAX_PIXEL_RATIO = 1.5;

export function createScene(container: HTMLElement): SceneContext {
  const initialWidth = Math.max(container.clientWidth, 1);
  const initialHeight = Math.max(container.clientHeight, 1);

  const scene = new THREE.Scene();
  scene.background = null;

  const camera = new THREE.PerspectiveCamera(45, initialWidth / initialHeight, 0.1, 1000);
  camera.position.set(4, 2, 6);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: 'default',
  });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
  renderer.setSize(initialWidth, initialHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = false;

  renderer.domElement.className = 'engine-canvas';
  container.appendChild(renderer.domElement);

  // Lightweight procedural environment for metallic engine surfaces (disposed on cleanup).
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const roomEnvironment = new RoomEnvironment();
  const envRenderTarget = pmremGenerator.fromScene(roomEnvironment, 0.04);
  scene.environment = envRenderTarget.texture;
  roomEnvironment.dispose();
  pmremGenerator.dispose();

  // Balanced studio lighting without expensive shadow maps for smooth Iris Xe performance.
  const hemisphereLight = new THREE.HemisphereLight(0xd4e0ef, 0x181c22, 0.52);
  scene.add(hemisphereLight);

  const keyLight = new THREE.DirectionalLight(0xf8fafc, 1.12);
  keyLight.position.set(8, 10, 8);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xb0c8e8, 0.48);
  fillLight.position.set(-8, 4, -6);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.52);
  rimLight.position.set(0, 6, -10);
  scene.add(rimLight);

  const floorGrid = createFloorGrid();
  scene.add(floorGrid.mesh);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enableRotate = true;
  controls.enableZoom = true;
  controls.enablePan = true;
  controls.screenSpacePanning = true;
  controls.target.set(0, 0, 0);
  controls.update();

  let needsRender = true;
  let disposed = false;
  let animationFrameId = 0;

  const previousPosition = new THREE.Vector3().copy(camera.position);
  const previousTarget = new THREE.Vector3().copy(controls.target);

  const handleControlChange = (): void => {
    needsRender = true;
  };
  controls.addEventListener('change', handleControlChange);

  const handleContextLost = (event: Event): void => {
    event.preventDefault();
  };
  renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

  const requestRender = (): void => {
    needsRender = true;
  };

  const animate = (): void => {
    if (disposed) {
      return;
    }
    animationFrameId = window.requestAnimationFrame(animate);
    controls.update();

    const cameraMoved =
      camera.position.distanceToSquared(previousPosition) > 1e-10 ||
      controls.target.distanceToSquared(previousTarget) > 1e-10;

    if (needsRender || cameraMoved) {
      floorGrid.updateCamera(camera.position);
      renderer.render(scene, camera);
      previousPosition.copy(camera.position);
      previousTarget.copy(controls.target);
      needsRender = false;
    }
  };
  animate();

  const resize = (width: number, height: number): void => {
    if (disposed) {
      return;
    }
    const safeWidth = Math.max(width, 1);
    const safeHeight = Math.max(height, 1);
    camera.aspect = safeWidth / safeHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
    renderer.setSize(safeWidth, safeHeight);
    needsRender = true;
  };

  const dispose = (): void => {
    if (disposed) {
      return;
    }
    disposed = true;
    window.cancelAnimationFrame(animationFrameId);
    controls.removeEventListener('change', handleControlChange);
    controls.dispose();
    renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);

    scene.remove(floorGrid.mesh);
    floorGrid.dispose();

    scene.environment = null;
    envRenderTarget.dispose();

    renderer.dispose();
    if (renderer.domElement.parentNode === container) {
      container.removeChild(renderer.domElement);
    }
  };

  const updateGridForSize = (size: THREE.Vector3): void => {
    floorGrid.updateForBounds(size);
    needsRender = true;
  };

  const setGridVisible = (visible: boolean): void => {
    if (floorGrid.mesh.visible !== visible) {
      floorGrid.mesh.visible = visible;
      needsRender = true;
    }
  };

  return {
    scene,
    camera,
    renderer,
    controls,
    updateGridForSize,
    setGridVisible,
    resize,
    requestRender,
    dispose,
  };
}
