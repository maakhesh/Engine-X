import { useEffect, useState } from 'react';
import { TOUR_STEPS, type TourActionKey } from '../tour/tourSteps';

export type TourPhase = 'hidden' | 'welcome' | 'active' | 'complete';

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface OnboardingTourProps {
  phase: TourPhase;
  stepIndex: number;
  completedActions: Readonly<Record<TourActionKey, boolean>>;
  onStartTour: () => void;
  onSkipTour: () => void;
  onNextStep: () => void;
  onPrevStep: () => void;
  onFinishTour: () => void;
  onRestartTour: () => void;
}

export function OnboardingTour({
  phase,
  stepIndex,
  completedActions,
  onStartTour,
  onSkipTour,
  onNextStep,
  onPrevStep,
  onFinishTour,
  onRestartTour,
}: OnboardingTourProps) {
  const [spotlight, setSpotlight] = useState<SpotlightRect | null>(null);

  const currentStep = phase === 'active' ? TOUR_STEPS[stepIndex] : null;
  const totalSteps = TOUR_STEPS.length;

  useEffect(() => {
    if (!currentStep) {
      setSpotlight(null);
      return;
    }

    const updateSpotlight = (): void => {
      const target = document.querySelector(currentStep.targetSelector);
      if (!(target instanceof HTMLElement)) {
        setSpotlight(null);
        return;
      }

      const rect = target.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        setSpotlight(null);
        return;
      }

      const pad = 6;
      setSpotlight({
        top: Math.max(0, rect.top - pad),
        left: Math.max(0, rect.left - pad),
        width: rect.width + pad * 2,
        height: rect.height + pad * 2,
      });
    };

    updateSpotlight();
    const timerId = window.setTimeout(updateSpotlight, 280);
    window.addEventListener('resize', updateSpotlight);
    window.addEventListener('scroll', updateSpotlight, true);

    return () => {
      window.clearTimeout(timerId);
      window.removeEventListener('resize', updateSpotlight);
      window.removeEventListener('scroll', updateSpotlight, true);
    };
  }, [currentStep, stepIndex]);

  useEffect(() => {
    if (phase === 'hidden') {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onSkipTour();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [phase, onSkipTour]);

  if (phase === 'hidden') {
    return null;
  }

  if (phase === 'welcome') {
    return (
      <div className="tour-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="tour-welcome-title">
        <div className="tour-modal-card">
          <div className="tour-badge">INTERACTIVE GUIDE</div>
          <h2 id="tour-welcome-title" className="tour-modal-title">
            Welcome to Engine-X
          </h2>
          <p className="tour-modal-body">
            Explore, manipulate, and inspect a 3D airplane engine using mouse,
            trackpad, and natural hand gestures.
          </p>
          <p className="tour-modal-question">
            Would you like a quick interactive tour?
          </p>
          <div className="tour-modal-actions">
            <button
              type="button"
              className="tour-btn tour-btn-secondary"
              onClick={onSkipTour}
            >
              Skip Tour
            </button>
            <button
              type="button"
              className="tour-btn tour-btn-primary"
              onClick={onStartTour}
            >
              Start Tour
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (phase === 'complete') {
    return (
      <div className="tour-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="tour-complete-title">
        <div className="tour-modal-card">
          <div className="tour-badge tour-badge-done">TOUR COMPLETE</div>
          <h2 id="tour-complete-title" className="tour-modal-title">
            You&apos;re Ready to Explore Engine-X
          </h2>
          <p className="tour-modal-body">
            Now you can inspect individual components, manipulate the engine,
            create exploded views, and explore natural hand-controlled
            interactions.
          </p>
          <div className="tour-modal-actions">
            <button
              type="button"
              className="tour-btn tour-btn-secondary"
              onClick={onRestartTour}
            >
              Restart Tour
            </button>
            <button
              type="button"
              className="tour-btn tour-btn-primary"
              onClick={onFinishTour}
            >
              Finish Tour
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!currentStep) {
    return null;
  }

  const isActionDone =
    currentStep.actionKey !== 'none' &&
    Boolean(completedActions[currentStep.actionKey]);
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === totalSteps - 1;
  const canAdvance = !currentStep.requiresAction || isActionDone;

  const positionClass =
    currentStep.cardPosition === 'right'
      ? 'tour-card tour-card-right'
      : currentStep.cardPosition === 'left'
        ? 'tour-card tour-card-left'
        : 'tour-card tour-card-bottom-left';

  return (
    <div className="tour-layer" aria-live="polite">
      {spotlight ? (
        <div
          className="tour-spotlight"
          style={{
            top: `${spotlight.top}px`,
            left: `${spotlight.left}px`,
            width: `${spotlight.width}px`,
            height: `${spotlight.height}px`,
          }}
          aria-hidden="true"
        />
      ) : null}

      <aside className={positionClass} role="dialog" aria-labelledby="tour-step-title">
        <div className="tour-card-top">
          <span className="tour-step-counter">
            Step {stepIndex + 1} of {totalSteps}
          </span>
          <button
            type="button"
            className="tour-link-btn"
            onClick={onSkipTour}
          >
            Skip Tour
          </button>
        </div>

        <div className="tour-progress-track" aria-hidden="true">
          <div
            className="tour-progress-fill"
            style={{ width: `${((stepIndex + 1) / totalSteps) * 100}%` }}
          />
        </div>

        <h3 id="tour-step-title" className="tour-card-title">
          {currentStep.title}
        </h3>
        <p className="tour-card-body">{currentStep.description}</p>

        {currentStep.showPinchDemo ? (
          <div className="tour-pinch-demo" aria-hidden="true">
            <svg viewBox="0 0 180 56" fill="none" xmlns="http://www.w3.org/2000/svg">
              <circle cx="48" cy="28" r="16" stroke="rgba(147,197,253,0.45)" strokeWidth="1.5" strokeDasharray="3 3" />
              <circle cx="38" cy="28" r="5" fill="#bae6fd" />
              <circle cx="58" cy="28" r="5" fill="#bae6fd" />
              <path d="M74 28H104" stroke="#93c5fd" strokeWidth="1.6" strokeLinecap="round" />
              <path d="M98 22L105 28L98 34" stroke="#93c5fd" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="132" cy="28" r="12" stroke="#60a5fa" strokeWidth="2" />
              <circle cx="132" cy="28" r="3" fill="#e0f2fe" />
            </svg>
            <span>Thumb + Index → Grab &amp; Move</span>
          </div>
        ) : null}

        {currentStep.bullets ? (
          <ul className="tour-card-list">
            {currentStep.bullets.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ) : null}

        {currentStep.sections ? (
          <div className="tour-card-sections">
            {currentStep.sections.map((section) => (
              <div key={section.heading} className="tour-card-section">
                <div className="tour-section-heading">{section.heading}</div>
                <p className="tour-section-body">{section.body}</p>
              </div>
            ))}
          </div>
        ) : null}

        {currentStep.extras ? (
          <div className="tour-card-extras">
            {currentStep.extras.map((extra) => (
              <p key={extra} className="tour-card-extra">
                {extra}
              </p>
            ))}
          </div>
        ) : null}

        {currentStep.actionPrompt ? (
          <div
            className={
              isActionDone
                ? 'tour-action-status tour-action-status-done'
                : 'tour-action-status'
            }
          >
            <span className="tour-action-dot" aria-hidden="true" />
            <span>
              {isActionDone ? 'Action completed — ready for next step' : currentStep.actionPrompt}
            </span>
          </div>
        ) : null}

        <div className="tour-card-footer">
          <button
            type="button"
            className="tour-btn tour-btn-secondary"
            onClick={onPrevStep}
            disabled={isFirst}
          >
            Back
          </button>

          <div className="tour-card-footer-right">
            {!canAdvance ? (
              <button
                type="button"
                className="tour-btn tour-btn-ghost"
                onClick={onNextStep}
              >
                Skip Step
              </button>
            ) : null}
            <button
              type="button"
              className="tour-btn tour-btn-primary"
              onClick={onNextStep}
              disabled={!canAdvance}
            >
              {isLast ? 'Finish' : 'Next'}
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
