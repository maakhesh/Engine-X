import { useEffect, useRef } from 'react';
import type { EngineInteraction } from '../interaction/engineInteraction';
import { createScene } from '../scene/createScene';
import {
  DEFAULT_MODEL_URL,
  disposeObject3D,
  loadEngineModel,
  ModelLoadError,
} from '../scene/loadEngineModel';
import type { LoadedEngine, SceneContext, ViewerState } from '../types/engine';

interface EngineViewportProps {
  modelUrl?: string;
  reloadKey: number;
  gridVisible?: boolean;
  engineInteraction?: EngineInteraction;
  onStateChange: (state: ViewerState) => void;
  onSceneReady?: (context: SceneContext, engine: LoadedEngine) => void;
}

const CLICK_DRAG_THRESHOLD_PX = 5;
const MOUSE_ROTATE_SENSITIVITY = 0.0085;

export function EngineViewport({
  modelUrl = DEFAULT_MODEL_URL,
  reloadKey,
  gridVisible = true,
  engineInteraction,
  onStateChange,
  onSceneReady,
}: EngineViewportProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneContextRef = useRef<SceneContext | null>(null);
  const loadedEngineRef = useRef<LoadedEngine | null>(null);
  const engineInteractionRef = useRef<EngineInteraction | undefined>(engineInteraction);
  const onStateChangeRef = useRef(onStateChange);
  const onSceneReadyRef = useRef(onSceneReady);

  useEffect(() => {
    engineInteractionRef.current = engineInteraction;
  }, [engineInteraction]);

  useEffect(() => {
    onStateChangeRef.current = onStateChange;
  }, [onStateChange]);

  useEffect(() => {
    onSceneReadyRef.current = onSceneReady;
  }, [onSceneReady]);

  useEffect(() => {
    sceneContextRef.current?.setGridVisible(gridVisible);
  }, [gridVisible]);

  // Initialize the Three.js scene, renderer, lighting, OrbitControls, and mouse/trackpad interaction once.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const sceneContext = createScene(container);
    sceneContext.setGridVisible(gridVisible);
    sceneContextRef.current = sceneContext;
    const dom = sceneContext.renderer.domElement;

    let dragMode: 'none' | 'grab' | 'rotate' | 'empty_orbit' = 'none';
    let downX = 0;
    let downY = 0;
    let lastX = 0;
    let lastY = 0;
    let activePointerId: number | null = null;

    const handlePointerDown = (event: PointerEvent): void => {
      if (event.button !== 0) {
        return;
      }

      const interaction = engineInteractionRef.current;
      if (!interaction) {
        return;
      }

      downX = event.clientX;
      downY = event.clientY;
      lastX = event.clientX;
      lastY = event.clientY;

      const hit = interaction.raycastAtClientPoint(event.clientX, event.clientY);
      if (hit) {
        activePointerId = event.pointerId;
        try {
          dom.setPointerCapture(event.pointerId);
        } catch {
          // Ignore if synthetic pointer cannot be captured
        }
        sceneContext.controls.enabled = false;

        if (event.shiftKey) {
          interaction.selectAtClientPoint(event.clientX, event.clientY, 'mouse');
          interaction.startRotateSelected('mouse');
          dragMode = 'rotate';
        } else {
          interaction.startGrab(event.clientX, event.clientY, 'mouse');
          dragMode = 'grab';
        }
      } else {
        sceneContext.controls.enabled = true;
        dragMode = 'empty_orbit';
      }
    };

    const handlePointerMove = (event: PointerEvent): void => {
      const interaction = engineInteractionRef.current;
      if (!interaction) {
        return;
      }

      if (dragMode === 'grab') {
        interaction.moveGrab(event.clientX, event.clientY, 'mouse');
        return;
      }

      if (dragMode === 'rotate') {
        const dx = event.clientX - lastX;
        const dy = event.clientY - lastY;
        lastX = event.clientX;
        lastY = event.clientY;
        interaction.rotateSelectedDelta(
          dx * MOUSE_ROTATE_SENSITIVITY,
          dy * MOUSE_ROTATE_SENSITIVITY,
          'mouse',
        );
        return;
      }

      if (dragMode === 'none' && event.buttons === 0) {
        interaction.hoverAtClientPoint(event.clientX, event.clientY, 'mouse');
      }
    };

    const finishPointerInteraction = (event: PointerEvent): void => {
      const interaction = engineInteractionRef.current;

      if (activePointerId !== null) {
        try {
          if (dom.hasPointerCapture(activePointerId)) {
            dom.releasePointerCapture(activePointerId);
          }
        } catch {
          // Ignore release errors
        }
        activePointerId = null;
      }

      if (dragMode === 'grab' || dragMode === 'rotate') {
        interaction?.releaseGrab('mouse');
        sceneContext.controls.enabled = true;
      } else if (dragMode === 'empty_orbit') {
        const movedSq =
          (event.clientX - downX) * (event.clientX - downX) +
          (event.clientY - downY) * (event.clientY - downY);
        if (movedSq <= CLICK_DRAG_THRESHOLD_PX * CLICK_DRAG_THRESHOLD_PX) {
          interaction?.clearSelection('mouse');
        }
      }

      dragMode = 'none';
    };

    const handlePointerLeave = (): void => {
      if (dragMode === 'none') {
        engineInteractionRef.current?.hoverAtClientPoint(-1, -1, 'mouse');
      }
    };

    dom.addEventListener('pointerdown', handlePointerDown);
    dom.addEventListener('pointermove', handlePointerMove);
    dom.addEventListener('pointerup', finishPointerInteraction);
    dom.addEventListener('pointercancel', finishPointerInteraction);
    dom.addEventListener('pointerleave', handlePointerLeave);

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) {
        return;
      }
      const { width, height } = entry.contentRect;
      sceneContext.resize(width, height);
    });
    resizeObserver.observe(container);

    const handleWindowResize = (): void => {
      sceneContext.resize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', handleWindowResize);

    return () => {
      dom.removeEventListener('pointerdown', handlePointerDown);
      dom.removeEventListener('pointermove', handlePointerMove);
      dom.removeEventListener('pointerup', finishPointerInteraction);
      dom.removeEventListener('pointercancel', finishPointerInteraction);
      dom.removeEventListener('pointerleave', handlePointerLeave);
      resizeObserver.disconnect();
      window.removeEventListener('resize', handleWindowResize);

      engineInteractionRef.current?.bindSceneContext(null, null, null);

      if (loadedEngineRef.current) {
        sceneContext.scene.remove(loadedEngineRef.current.wrapper);
        disposeObject3D(loadedEngineRef.current.wrapper);
        loadedEngineRef.current = null;
      }

      sceneContext.dispose();
      sceneContextRef.current = null;
    };
  }, []);

  // Load or swap the active GLB model while preserving the scene and controls.
  useEffect(() => {
    const sceneContext = sceneContextRef.current;
    if (!sceneContext) {
      return;
    }

    const abortController = new AbortController();

    engineInteractionRef.current?.bindSceneContext(sceneContext, null, null);

    if (loadedEngineRef.current) {
      sceneContext.scene.remove(loadedEngineRef.current.wrapper);
      disposeObject3D(loadedEngineRef.current.wrapper);
      loadedEngineRef.current = null;
      sceneContext.requestRender();
    }

    onStateChangeRef.current({
      status: 'loading',
      progress: null,
      summary: null,
      errorMessage: null,
      errorDetail: null,
    });

    loadEngineModel({
      url: modelUrl,
      camera: sceneContext.camera,
      controls: sceneContext.controls,
      signal: abortController.signal,
      onProgress: (progress) => {
        onStateChangeRef.current({
          status: 'loading',
          progress,
          summary: null,
          errorMessage: null,
          errorDetail: null,
        });
      },
    })
      .then((engine) => {
        if (abortController.signal.aborted) {
          disposeObject3D(engine.wrapper);
          return;
        }

        loadedEngineRef.current = engine;
        sceneContext.updateGridForSize(engine.size);
        sceneContext.scene.add(engine.wrapper);
        engineInteractionRef.current?.bindSceneContext(
          sceneContext,
          engine.model,
          engine.wrapper,
        );
        sceneContext.requestRender();

        onStateChangeRef.current({
          status: 'loaded',
          progress: { loadedBytes: 0, totalBytes: 0, percent: 100 },
          summary: engine.summary,
          errorMessage: null,
          errorDetail: null,
        });

        onSceneReadyRef.current?.(sceneContext, engine);
      })
      .catch((error: unknown) => {
        if (abortController.signal.aborted) {
          return;
        }
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }

        const errorMessage =
          error instanceof ModelLoadError
            ? error.message
            : 'Failed to load the 3D engine model.';
        const errorDetail =
          error instanceof ModelLoadError
            ? error.detail
            : error instanceof Error
              ? error.message
              : 'Ensure the selected GLB file exists and is valid.';
        console.error('[Engine Explorer] Model load error:', error);

        onStateChangeRef.current({
          status: 'error',
          progress: null,
          summary: null,
          errorMessage,
          errorDetail,
        });
      });

    return () => {
      abortController.abort();
    };
  }, [modelUrl, reloadKey]);

  return (
    <div
      ref={containerRef}
      className="viewport-canvas-host"
      aria-label="Interactive 3D aeroplane engine viewport"
    />
  );
}
