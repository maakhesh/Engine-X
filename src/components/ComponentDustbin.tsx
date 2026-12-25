import { useEffect, useRef } from 'react';
import type { EngineInteraction } from '../interaction/engineInteraction';

interface ComponentDustbinProps {
  engineInteraction: EngineInteraction;
  isGrabbing: boolean;
  isOverDustbin: boolean;
}

export function ComponentDustbin({
  engineInteraction,
  isGrabbing,
  isOverDustbin,
}: ComponentDustbinProps) {
  const dropZoneRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    engineInteraction.setDustbinElement(dropZoneRef.current);
    return () => {
      engineInteraction.setDustbinElement(null);
    };
  }, [engineInteraction]);

  const className = [
    'component-dustbin',
    isGrabbing ? 'component-dustbin-ready' : '',
    isOverDustbin ? 'component-dustbin-active' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      ref={dropZoneRef}
      data-tour="dustbin"
      className={className}
      role="region"
      aria-label="Component removal dustbin"
      title="Drag a grabbed engine component here and release to remove it for this session"
    >
      <svg
        className="dustbin-icon"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <path
          d="M4 7H20M9 7V5C9 4.44772 9.44772 4 10 4H14C14.5523 4 15 4.44772 15 5V7M6.5 7L7.3 19C7.35 19.56 7.82 20 8.38 20H15.62C16.18 20 16.65 19.56 16.7 19L17.5 7"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M10 11V16.2M14 11V16.2"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
      <span className="dustbin-label">
        {isOverDustbin ? 'DROP' : 'TRASH'}
      </span>
    </div>
  );
}
