export type NavigationCategoryId = 'airplane' | 'car' | 'anatomy';

interface CategoryIllustrationProps {
  category: NavigationCategoryId;
}

export function CategoryIllustration({ category }: CategoryIllustrationProps) {
  if (category === 'airplane') {
    return (
      <svg
        className="tile-illustration"
        viewBox="0 0 120 88"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {/* Outer turbofan nacelle & exhaust silhouette */}
        <path
          d="M22 24 C22 17 30 14 44 14 L84 18 L104 26 L104 62 L84 70 L44 74 C30 74 22 71 22 64 Z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeOpacity="0.85"
          fill="rgba(77, 148, 255, 0.06)"
        />
        {/* Intake lip & front fan ring */}
        <ellipse
          cx="38"
          cy="44"
          rx="15"
          ry="28"
          stroke="currentColor"
          strokeWidth="1.5"
          fill="rgba(9, 13, 19, 0.55)"
        />
        <ellipse
          cx="38"
          cy="44"
          rx="10.5"
          ry="20"
          stroke="currentColor"
          strokeWidth="1"
          strokeOpacity="0.55"
        />
        {/* Fan blades */}
        <line x1="38" y1="18" x2="38" y2="70" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.7" />
        <line x1="25" y1="44" x2="51" y2="44" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.7" />
        <line x1="28.5" y1="26" x2="47.5" y2="62" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.55" />
        <line x1="47.5" y1="26" x2="28.5" y2="62" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.55" />
        {/* Spinner hub */}
        <circle cx="38" cy="44" r="4.5" fill="currentColor" fillOpacity="0.9" />
        {/* Compressor & turbine rings */}
        <path d="M58 16 C63 28 63 60 58 72" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.5" />
        <path d="M72 17.5 C76 29 76 59 72 70.5" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.5" />
        <path d="M86 19.5 C89 30 89 58 86 68.5" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.45" />
        {/* Exhaust center cone */}
        <path
          d="M104 34 L115 44 L104 54"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeOpacity="0.8"
          fill="rgba(77, 148, 255, 0.08)"
        />
      </svg>
    );
  }

  if (category === 'car') {
    return (
      <svg
        className="tile-illustration"
        viewBox="0 0 120 88"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {/* Engine block & cylinder head */}
        <path
          d="M28 24 L84 24 L92 34 L92 66 L32 66 L24 56 L24 32 Z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeOpacity="0.85"
          fill="rgba(148, 163, 184, 0.06)"
        />
        {/* Valve cover */}
        <rect
          x="32"
          y="16"
          width="48"
          height="8"
          rx="2"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeOpacity="0.8"
        />
        {/* Four cylinder chambers / pistons */}
        <rect x="35" y="31" width="9" height="19" rx="1.5" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.65" />
        <rect x="48" y="31" width="9" height="19" rx="1.5" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.65" />
        <rect x="61" y="31" width="9" height="19" rx="1.5" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.65" />
        <rect x="74" y="31" width="9" height="19" rx="1.5" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.65" />
        {/* Oil pan */}
        <path
          d="M36 66 L86 66 L82 74 L40 74 Z"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeOpacity="0.6"
        />
        {/* Front crank & belt pulleys */}
        <circle cx="22" cy="54" r="6.5" stroke="currentColor" strokeWidth="1.3" fill="rgba(9, 13, 19, 0.65)" />
        <circle cx="22" cy="36" r="4" stroke="currentColor" strokeWidth="1.2" fill="rgba(9, 13, 19, 0.65)" />
        <line x1="16" y1="36" x2="15.5" y2="54" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.6" />
        {/* Exhaust / intake manifold */}
        <path d="M92 36 L104 38 L104 54 L92 56" stroke="currentColor" strokeWidth="1.3" strokeOpacity="0.7" />
      </svg>
    );
  }

  return (
    <svg
      className="tile-illustration"
      viewBox="0 0 120 88"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Cranium */}
      <circle
        cx="60"
        cy="17"
        r="8.5"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeOpacity="0.85"
        fill="rgba(148, 163, 184, 0.06)"
      />
      {/* Spine */}
      <line x1="60" y1="26" x2="60" y2="62" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.8" />
      {/* Shoulders / clavicles */}
      <path d="M36 33 Q48 29 60 31 Q72 29 84 33" stroke="currentColor" strokeWidth="1.4" strokeOpacity="0.85" />
      {/* Ribcage */}
      <path
        d="M44 35 C42 46 45 55 54 56 M76 35 C78 46 75 55 66 56"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeOpacity="0.8"
      />
      <path d="M46 40 Q60 43 74 40" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.6" />
      <path d="M45 45 Q60 48 75 45" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.6" />
      <path d="M47 50 Q60 53 73 50" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.55" />
      {/* Arms outline */}
      <path d="M36 33 L29 56 L26 70" stroke="currentColor" strokeWidth="1.3" strokeOpacity="0.55" strokeLinecap="round" />
      <path d="M84 33 L91 56 L94 70" stroke="currentColor" strokeWidth="1.3" strokeOpacity="0.55" strokeLinecap="round" />
      {/* Pelvis */}
      <path
        d="M47 61 Q60 68 73 61 L70 70 Q60 73 50 70 Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeOpacity="0.8"
        fill="rgba(148, 163, 184, 0.06)"
      />
      {/* Upper femurs */}
      <line x1="51" y1="70" x2="48" y2="82" stroke="currentColor" strokeWidth="1.3" strokeOpacity="0.6" strokeLinecap="round" />
      <line x1="69" y1="70" x2="72" y2="82" stroke="currentColor" strokeWidth="1.3" strokeOpacity="0.6" strokeLinecap="round" />
    </svg>
  );
}
