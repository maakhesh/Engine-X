export const TOUR_STORAGE_KEY = 'engine-explorer.tour-status.v1';

export type TourActionKey =
  | 'select_airplane'
  | 'open_assembled'
  | 'mouse_move'
  | 'enable_vision'
  | 'hand_grab'
  | 'none'
  | 'explode_view'
  | 'rotate_engine';

export interface TourStep {
  id: string;
  title: string;
  description: string;
  targetSelector: string;
  actionKey: TourActionKey;
  actionPrompt?: string;
  bullets?: readonly string[];
  sections?: ReadonlyArray<{ heading: string; body: string }>;
  extras?: readonly string[];
  showPinchDemo?: boolean;
  requiresAction: boolean;
  cardPosition?: 'right' | 'left' | 'bottom-left' | 'top-center';
}

export const TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'select-model',
    title: 'Select Your 3D Model',
    description:
      'Start by selecting the model you want to explore. For now, choose Airplane Engine. Other models can be introduced when they become available.',
    targetSelector: '[data-tour="left-nav"]',
    actionKey: 'select_airplane',
    actionPrompt: 'Click AIRPLANE ENGINE to continue',
    requiresAction: true,
    cardPosition: 'right',
  },
  {
    id: 'assembled-view',
    title: 'Assembled View',
    description:
      'This is the complete airplane engine assembly. All components are positioned together so you can understand how the engine looks as a whole.',
    targetSelector: '[data-tour="view-assembled"]',
    actionKey: 'open_assembled',
    actionPrompt: 'Click ASSEMBLED VIEW to open it',
    requiresAction: true,
    cardPosition: 'right',
  },
  {
    id: 'mouse-controls',
    title: 'Explore Individual Components Using Mouse',
    description:
      'You can interact with individual engine components using your mouse or trackpad.',
    targetSelector: '[data-tour="viewport"]',
    actionKey: 'mouse_move',
    actionPrompt: 'Select and drag one engine component',
    bullets: [
      'Hover over a component to highlight it.',
      'Click to select it.',
      'Click and drag to move it.',
      'Shift + drag to rotate the selected component.',
      'Use the mouse wheel or two-finger trackpad scrolling to zoom the camera.',
      'Click empty space to clear selection.',
    ],
    requiresAction: true,
    cardPosition: 'bottom-left',
  },
  {
    id: 'enable-vision',
    title: 'Enable Computer Vision',
    description:
      "Now let's explore hands-free interaction. Enable your webcam to allow Engine-X to track your hand movements.",
    targetSelector: '[data-tour="vision-toggle"]',
    actionKey: 'enable_vision',
    actionPrompt: 'Click Vision Off to enable your webcam (or skip this step)',
    bullets: [
      'Grant camera permission when the browser asks.',
      'Keep your hand visible in the camera frame.',
      'Wait until hand tracking becomes active.',
      'The pinch cursor indicates the tracked interaction position.',
    ],
    requiresAction: true,
    cardPosition: 'left',
  },
  {
    id: 'pinch-grab',
    title: 'Pinch, Grab and Move',
    description:
      'Bring your thumb and index finger together to grab an individual engine component. Move your hand to move the component. Separate your fingers to release it.',
    targetSelector: '[data-tour="viewport"]',
    actionKey: 'hand_grab',
    actionPrompt: 'Try pinching and moving a component (or skip this step)',
    bullets: [
      'Pinch = Grab.',
      'Hand movement = Move.',
      'Release pinch = Drop.',
    ],
    showPinchDemo: true,
    requiresAction: false,
    cardPosition: 'bottom-left',
  },
  {
    id: 'rotate-and-depth',
    title: 'Rotate and Adjust Component Depth',
    description: 'These controls affect only the currently grabbed component.',
    targetSelector: '[data-tour="viewport"]',
    actionKey: 'none',
    sections: [
      {
        heading: 'Component Rotation',
        body: 'Keep pinching the component and rotate your wrist. The selected component rotates while remaining attached to your hand.',
      },
      {
        heading: 'Move Closer or Farther',
        body: 'While holding a component, increase the distance between your thumb and index finger to bring it closer to the camera. Decrease the distance to move it farther away.',
      },
    ],
    requiresAction: false,
    cardPosition: 'bottom-left',
  },
  {
    id: 'two-hand-explode',
    title: 'Two-Hand Exploded View',
    description:
      'Show both hands. Bring them closer together, then move them apart quickly. Engine-X will separate the engine into an exploded arrangement.',
    targetSelector: '[data-tour="viewport"]',
    actionKey: 'explode_view',
    actionPrompt: 'Try the two-hand explode gesture (or click Exploded View / Skip)',
    bullets: [
      'Both hands must be visible.',
      'Bring hands together first.',
      'Move them apart deliberately.',
      'The entire engine separates into an organized exploded view.',
    ],
    extras: [
      'This is a global engine action and does not require grabbing individual components.',
    ],
    requiresAction: false,
    cardPosition: 'bottom-left',
  },
  {
    id: 'rotate-engine-and-tools',
    title: 'Rotate the Entire Engine',
    description:
      'Open your palm fully and move your hand horizontally across the screen.',
    targetSelector: '[data-tour="dustbin"]',
    actionKey: 'rotate_engine',
    bullets: [
      'Right to left = approximately 270–300 degrees clockwise.',
      'Left to right = approximately 270–300 degrees counterclockwise.',
      'Wrist rotation is not required.',
      'Keep your palm fully open.',
      'Do not pinch during this gesture.',
    ],
    extras: [
      'Dustbin: Drag a component into the dustbin icon and release it to remove that component from the current session. Refreshing the page restores the original model.',
      'Fullscreen: Use the fullscreen button in the header to expand your engineering workspace.',
    ],
    requiresAction: false,
    cardPosition: 'left',
  },
];
