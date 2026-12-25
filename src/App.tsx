import { useCallback, useEffect, useMemo, useState } from 'react';
import { CameraPreview } from './components/CameraPreview';
import { ComponentDustbin } from './components/ComponentDustbin';
import { EngineNav } from './components/EngineNav';
import { EngineViewport } from './components/EngineViewport';
import {
  GestureDebugPanel,
  type GestureDebugSnapshot,
} from './components/GestureDebugPanel';
import { OnboardingTour, type TourPhase } from './components/OnboardingTour';
import { StatusOverlay } from './components/StatusOverlay';
import { VisionControls } from './components/VisionControls';
import { EngineInteraction } from './interaction/engineInteraction';
import { GestureController } from './interaction/gestureController';
import type { InteractionStatusSnapshot } from './interaction/interactionTypes';
import {
  TOUR_STEPS,
  TOUR_STORAGE_KEY,
  type TourActionKey,
} from './tour/tourSteps';
import type {
  EngineViewConfig,
  EngineViewMode,
  LoadedEngine,
  SceneContext,
  ViewerState,
} from './types/engine';
import { CameraManager } from './vision/cameraManager';
import { CustomGestureRecognizer } from './vision/gestureRecognition';
import { MediaPipeHandTracker } from './vision/handTracker';
import type { CameraStatus, TrackingStatus } from './vision/visionTypes';
import './styles/app.css';

const ENGINE_VIEWS: Record<EngineViewMode, EngineViewConfig> = {
  assembled: {
    id: 'assembled',
    label: 'Assembled View',
    modelUrl: `${import.meta.env.BASE_URL}models/Engine-X-assembled.glb`,
    displayPath: 'public/models/Engine-X-assembled.glb',
  },
  exploded: {
    id: 'exploded',
    label: 'Exploded View',
    modelUrl: `${import.meta.env.BASE_URL}models/Engine-X-v2.glb`,
    displayPath: 'public/models/Engine-X-v2.glb',
  },
};

const VIEW_LIST: EngineViewConfig[] = [ENGINE_VIEWS.assembled, ENGINE_VIEWS.exploded];

const INITIAL_VIEWER_STATE: ViewerState = {
  status: 'loading',
  progress: null,
  summary: null,
  errorMessage: null,
  errorDetail: null,
};

const INITIAL_DEBUG_SNAPSHOT: GestureDebugSnapshot = {
  handCount: 0,
  gesture: 'none',
  confidence: 0,
  lifecycleState: 'idle',
  perHand: [],
  twoHandDistance: null,
  twoHandDelta: null,
};

const INITIAL_INTERACTION_STATUS: InteractionStatusSnapshot = {
  source: 'none',
  mode: 'idle',
  hoveredComponent: null,
  selectedComponent: null,
  isOverDustbin: false,
};

const EMPTY_COMPLETED_ACTIONS: Record<TourActionKey, boolean> = {
  select_airplane: false,
  open_assembled: false,
  mouse_move: false,
  enable_vision: false,
  hand_grab: false,
  none: false,
  explode_view: false,
  rotate_engine: false,
};

function getInitialTourPhase(): TourPhase {
  try {
    const saved = window.localStorage.getItem(TOUR_STORAGE_KEY);
    return saved ? 'hidden' : 'welcome';
  } catch {
    return 'welcome';
  }
}

function saveTourStatus(status: 'completed' | 'skipped'): void {
  try {
    window.localStorage.setItem(TOUR_STORAGE_KEY, status);
  } catch {
    // Ignore storage errors (private mode / blocked storage)
  }
}

export function App() {
  const [activeView, setActiveView] = useState<EngineViewMode>('assembled');
  const [viewerState, setViewerState] = useState<ViewerState>(INITIAL_VIEWER_STATE);
  const [reloadKey, setReloadKey] = useState(0);

  const [visionEnabled, setVisionEnabled] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [debugVisible, setDebugVisible] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [trackingStatus, setTrackingStatus] = useState<TrackingStatus>('uninitialized');
  const [trackingError, setTrackingError] = useState<string | null>(null);
  const [detectedHands, setDetectedHands] = useState(0);
  const [debugSnapshot, setDebugSnapshot] =
    useState<GestureDebugSnapshot>(INITIAL_DEBUG_SNAPSHOT);
  const [interactionStatus, setInteractionStatus] =
    useState<InteractionStatusSnapshot>(INITIAL_INTERACTION_STATUS);

  const [tourPhase, setTourPhase] = useState<TourPhase>(getInitialTourPhase);
  const [tourStepIndex, setTourStepIndex] = useState(0);
  const [completedTourActions, setCompletedTourActions] = useState<
    Record<TourActionKey, boolean>
  >(EMPTY_COMPLETED_ACTIONS);

  const currentView = ENGINE_VIEWS[activeView];

  const visionPipeline = useMemo(() => {
    const cameraManager = new CameraManager();
    const handTracker = new MediaPipeHandTracker();
    const gestureRecognizer = new CustomGestureRecognizer();
    const engineInteraction = new EngineInteraction();
    const gestureController = new GestureController(engineInteraction);

    return {
      cameraManager,
      handTracker,
      gestureRecognizer,
      engineInteraction,
      gestureController,
    };
  }, []);

  const handleSelectView = useCallback((mode: EngineViewMode) => {
    setActiveView((current) => (current === mode ? current : mode));
    if (mode === 'assembled') {
      setCompletedTourActions((prev) =>
        prev.open_assembled ? prev : { ...prev, open_assembled: true },
      );
    } else if (mode === 'exploded') {
      setCompletedTourActions((prev) =>
        prev.explode_view ? prev : { ...prev, explode_view: true },
      );
    }
  }, []);

  const handleAirplaneSelect = useCallback(() => {
    setCompletedTourActions((prev) =>
      prev.select_airplane ? prev : { ...prev, select_airplane: true },
    );
  }, []);

  const handleStartTour = useCallback(() => {
    setCompletedTourActions(EMPTY_COMPLETED_ACTIONS);
    setTourStepIndex(0);
    setTourPhase('active');
  }, []);

  const handleSkipTour = useCallback(() => {
    saveTourStatus('skipped');
    setTourPhase('hidden');
  }, []);

  const handleFinishTour = useCallback(() => {
    saveTourStatus('completed');
    setTourPhase('hidden');
  }, []);

  const handleNextTourStep = useCallback(() => {
    setTourStepIndex((current) => {
      if (current >= TOUR_STEPS.length - 1) {
        setTourPhase('complete');
        return current;
      }
      return current + 1;
    });
  }, []);

  const handlePrevTourStep = useCallback(() => {
    setTourStepIndex((current) => Math.max(0, current - 1));
  }, []);

  const handleOpenTour = useCallback(() => {
    setCompletedTourActions(EMPTY_COMPLETED_ACTIONS);
    setTourStepIndex(0);
    setTourPhase('active');
  }, []);

  // Track real user interactions for tour step completion
  useEffect(() => {
    if (tourPhase !== 'active') {
      return;
    }
    if (visionEnabled) {
      setCompletedTourActions((prev) =>
        prev.enable_vision ? prev : { ...prev, enable_vision: true },
      );
    }
    if (
      interactionStatus.source === 'mouse' &&
      (interactionStatus.mode === 'grabbing' || interactionStatus.mode === 'rotating')
    ) {
      setCompletedTourActions((prev) =>
        prev.mouse_move ? prev : { ...prev, mouse_move: true },
      );
    }
    if (interactionStatus.source === 'hand' && interactionStatus.mode === 'grabbing') {
      setCompletedTourActions((prev) =>
        prev.hand_grab ? prev : { ...prev, hand_grab: true },
      );
    }
    if (interactionStatus.mode === 'rotating_engine') {
      setCompletedTourActions((prev) =>
        prev.rotate_engine ? prev : { ...prev, rotate_engine: true },
      );
    }
  }, [tourPhase, visionEnabled, interactionStatus]);

  useEffect(() => {
    visionPipeline.engineInteraction.updateHooks({
      onSwitchView: handleSelectView,
      onStatusChange: setInteractionStatus,
    });
  }, [visionPipeline, handleSelectView]);

  useEffect(() => {
    const unsubscribeCamera = visionPipeline.cameraManager.onStatusChange((snapshot) => {
      setCameraStatus(snapshot.status);
      setCameraError(snapshot.errorMessage);
    });
    const unsubscribeTracker = visionPipeline.handTracker.onStatusChange((snapshot) => {
      setTrackingStatus(snapshot.status);
      setTrackingError(snapshot.errorMessage);
    });

    return () => {
      unsubscribeCamera();
      unsubscribeTracker();
      visionPipeline.cameraManager.dispose();
      visionPipeline.handTracker.dispose();
      visionPipeline.engineInteraction.bindSceneContext(null);
    };
  }, [visionPipeline]);

  const handleToggleVision = useCallback(() => {
    if (!visionEnabled) {
      setVisionEnabled(true);
      void visionPipeline.cameraManager.start();
      void visionPipeline.handTracker.initialize();
    } else {
      setVisionEnabled(false);
      setDebugVisible(false);
      visionPipeline.cameraManager.stop();
      visionPipeline.handTracker.dispose();
      visionPipeline.gestureRecognizer.reset();
      visionPipeline.gestureController.reset();
      setDetectedHands(0);
      setDebugSnapshot(INITIAL_DEBUG_SNAPSHOT);
    }
  }, [visionEnabled, visionPipeline]);

  const handleStopVision = useCallback(() => {
    setVisionEnabled(false);
    setDebugVisible(false);
    visionPipeline.cameraManager.stop();
    visionPipeline.handTracker.dispose();
    visionPipeline.gestureRecognizer.reset();
    visionPipeline.gestureController.reset();
    setDetectedHands(0);
    setDebugSnapshot(INITIAL_DEBUG_SNAPSHOT);
  }, [visionPipeline]);

  const handleToggleDebug = useCallback(() => {
    setDebugVisible((prev) => !prev);
  }, []);

  useEffect(() => {
    const handleFullscreenChange = (): void => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      window.dispatchEvent(new Event('resize'));
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen().catch(() => {
        // Ignore if browser blocks fullscreen outside user gesture
      });
    } else {
      void document.exitFullscreen().catch(() => {
        // Ignore exit errors
      });
    }
  }, []);

  const handleSceneReady = useCallback(
    (_context: SceneContext, _engine: LoadedEngine) => {
      // Scene and model root are bound directly inside EngineViewport.
    },
    [],
  );

  const handleRetry = useCallback(() => {
    setReloadKey((current) => current + 1);
  }, []);

  const statusText = (() => {
    if (viewerState.status === 'loaded' && viewerState.summary) {
      return `${viewerState.summary.meshCount} meshes · ${viewerState.summary.totalObjects} objects`;
    }
    if (viewerState.status === 'error') {
      return 'Model unavailable';
    }
    return 'Loading model…';
  })();

  const statusDotClass =
    viewerState.status === 'loaded'
      ? 'status-dot status-dot-loaded'
      : viewerState.status === 'error'
        ? 'status-dot status-dot-error'
        : 'status-dot status-dot-loading';

  return (
    <>
      <CameraPreview
        enabled={visionEnabled}
        cameraStatus={cameraStatus}
        trackingStatus={trackingStatus}
        errorMessage={cameraError ?? trackingError}
        debugVisible={debugVisible}
        cameraManager={visionPipeline.cameraManager}
        handTracker={visionPipeline.handTracker}
        gestureRecognizer={visionPipeline.gestureRecognizer}
        gestureController={visionPipeline.gestureController}
        onDetectedHandsChange={setDetectedHands}
        onDebugUpdate={setDebugSnapshot}
        onStop={handleStopVision}
      />

      <div className="app-shell">
        <header className="app-header">
          <div className="brand-group">
            <h1 className="brand-title">Engine Explorer</h1>
            <span className="brand-subtitle">Interactive 3D Aeroplane Engine Viewer</span>
          </div>

          <div className="header-right">
            <VisionControls
              enabled={visionEnabled}
              cameraStatus={cameraStatus}
              trackingStatus={trackingStatus}
              detectedHands={detectedHands}
              debugVisible={debugVisible}
              onToggle={handleToggleVision}
              onToggleDebug={handleToggleDebug}
            />
            <button
              type="button"
              className="tour-header-btn"
              onClick={handleOpenTour}
              title="Replay the interactive Engine-X tour"
            >
              Tour
            </button>
            <button
              type="button"
              data-tour="fullscreen"
              className={
                isFullscreen
                  ? 'fullscreen-button fullscreen-button-active'
                  : 'fullscreen-button'
              }
              aria-pressed={isFullscreen}
              onClick={handleToggleFullscreen}
              title={isFullscreen ? 'Exit fullscreen (Esc)' : 'Enter fullscreen'}
            >
              <svg
                className="fullscreen-icon"
                viewBox="0 0 16 16"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
              >
                {isFullscreen ? (
                  <path
                    d="M6 2.5V6H2.5M10 2.5V6H13.5M6 13.5V10H2.5M10 13.5V10H13.5"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ) : (
                  <path
                    d="M2.5 6V2.5H6M13.5 6V2.5H10M2.5 10V13.5H6M13.5 10V13.5H10"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
              </svg>
              <span>{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
            </button>
            <div className="header-status" aria-live="polite">
              <span className={statusDotClass} aria-hidden="true" />
              <span>{statusText}</span>
            </div>
          </div>
        </header>

        <main className="workspace-main">
          <EngineNav
            views={VIEW_LIST}
            activeView={activeView}
            onSelectView={handleSelectView}
            onAirplaneSelect={handleAirplaneSelect}
          />

          <section
            className="viewport-stage"
            aria-label="3D Engine Viewport"
            data-tour="viewport"
          >
            <EngineViewport
              modelUrl={currentView.modelUrl}
              reloadKey={reloadKey}
              gridVisible={!visionEnabled}
              engineInteraction={visionPipeline.engineInteraction}
              onStateChange={setViewerState}
              onSceneReady={handleSceneReady}
            />
            {interactionStatus.selectedComponent ||
            interactionStatus.hoveredComponent ||
            interactionStatus.mode === 'rotating_engine' ? (
              <div className="interaction-pill" aria-live="polite">
                <span className="interaction-pill-mode">
                  {interactionStatus.mode === 'rotating_engine'
                    ? 'ROTATING ENGINE'
                    : interactionStatus.mode.toUpperCase()}
                </span>
                <span className="interaction-pill-name">
                  {interactionStatus.mode === 'rotating_engine'
                    ? 'Full Assembly'
                    : (interactionStatus.selectedComponent ??
                      interactionStatus.hoveredComponent)}
                </span>
              </div>
            ) : null}
            <ComponentDustbin
              engineInteraction={visionPipeline.engineInteraction}
              isGrabbing={interactionStatus.mode === 'grabbing'}
              isOverDustbin={interactionStatus.isOverDustbin}
            />
            <GestureDebugPanel
              visible={visionEnabled && debugVisible}
              cameraStatus={cameraStatus}
              trackingStatus={trackingStatus}
              snapshot={debugSnapshot}
            />
            <StatusOverlay
              state={viewerState}
              modelPath={currentView.displayPath}
              onRetry={handleRetry}
            />
          </section>
        </main>

        <footer className="app-footer">
          <div className="controls-hint">
            <span>
              <strong>Click / Drag</strong> Select &amp; move part
            </span>
            <span>
              <strong>Shift + Drag</strong> Rotate part
            </span>
            <span>
              <strong>Scroll</strong> Zoom
            </span>
            <span>
              <strong>Drag empty</strong> Orbit
            </span>
          </div>
          <span className="footer-model-label">{currentView.displayPath}</span>
        </footer>
      </div>

      <OnboardingTour
        phase={tourPhase}
        stepIndex={tourStepIndex}
        completedActions={completedTourActions}
        onStartTour={handleStartTour}
        onSkipTour={handleSkipTour}
        onNextStep={handleNextTourStep}
        onPrevStep={handlePrevTourStep}
        onFinishTour={handleFinishTour}
        onRestartTour={handleStartTour}
      />
    </>
  );
}

export default App;
