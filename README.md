# Engine-X

**Interactive 3D Engine Explorer**

<https://engine-x-seven.vercel.app/>

[**Launch Live Demo →**](https://engine-x-seven.vercel.app/)

Explore an interactive 3D airplane engine with:
- Assembled and exploded views
- Mouse-based component selection and manipulation
- Hand gesture interaction using computer vision
- Interactive 3D model exploration

## Core Functionality

### 1. 3D Engine Exploration
- Detailed airplane engine visualization.
- Assembled and exploded model views.
- Individual component selection and manipulation.
- Interactive rotation, positioning, and zoom.
- Component removal from the current session.

### 2. Computer Vision Interaction
- Real-time hand tracking through webcam.
- 21-point hand landmark detection using MediaPipe.
- Gesture recognition for natural interaction.
- Visual hand landmark and gesture feedback.
- Camera-based interaction integrated with the 3D viewport.

### 3. Gesture Controls

| Gesture | Action |
|---|---|
| Pinch and move | Grab and move a component |
| Release pinch | Drop the component |
| Pinch + wrist rotation | Rotate selected component |
| Spread or close thumb and index finger | Adjust component depth |
| Two hands moving apart | Switch to exploded view |
| Open-palm horizontal swipe | Rotate the entire engine |

### 4. Interaction Architecture

Engine-X uses a shared interaction system to process mouse and hand inputs.

**Interaction Pipeline:**

`Camera Manager → MediaPipe Hand Tracker → Gesture Recognition → Gesture Controller → 3D Interaction Engine`

The system translates recognized gestures into commands that manipulate objects in the Three.js scene.

Mouse and trackpad interactions use the same underlying interaction engine.

## Technical Highlights

- Real-time 3D rendering with Three.js.
- GLB-based 3D model loading.
- Component-level transformations.
- Raycasting for object selection.
- Hand landmark-based gesture recognition.
- Webcam stream management and cleanup.
- Responsive viewport and fullscreen support.
- Separate assembled and exploded model states.

## Project Structure

```text
Engine-X/
├── blender/
│   └── 3D source models
├── public/
│   └── models/
│       └── GLB and component assets
├── src/
│   ├── components/
│   ├── vision/
│   ├── gestures/
│   ├── interaction/
│   └── engine/
├── package.json
└── vite.config.ts
```

## Usage Notes

- Webcam access is optional.
- Mouse and trackpad controls work without camera access.
- Hand tracking requires camera permission.
- The application requires a browser supporting WebGL.

## Future Scope

- Interactive car engine visualization.
- Human anatomy exploration.
- More mechanical models and educational content.
- Improved gesture recognition and interaction precision.
