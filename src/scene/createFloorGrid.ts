import * as THREE from 'three';

export interface FloorGridController {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  updateForBounds: (size: THREE.Vector3) => void;
  updateCamera: (cameraPosition: THREE.Vector3) => void;
  dispose: () => void;
}

const VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPosition;

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uCameraPos;
  uniform float uMinorStep;
  uniform float uMajorStep;
  uniform float uFadeStart;
  uniform float uFadeEnd;

  varying vec3 vWorldPosition;

  // Returns vec2(coreMask, glowMask) and fades out cleanly before aliasing
  vec3 gridLineWithGlow(float coord, float stepSize, float corePx, float glowPx) {
    float scaled = coord / stepSize;
    float deriv = max(fwidth(scaled), 0.0001);
    float dist = abs(fract(scaled - 0.5) - 0.5) / deriv;

    // Anti-moiré fade when a grid cell shrinks below ~5 pixels on screen
    float densityFade = smoothstep(0.32, 0.08, deriv);
    float core = (1.0 - smoothstep(corePx * 0.45, corePx, dist)) * densityFade;
    float glow = exp(-pow(dist / max(glowPx, 0.5), 2.0) * 2.2) * densityFade;
    return vec3(core, glow, densityFade);
  }

  vec2 axisLineWithGlow(float coord, float stepSize, float corePx, float glowPx) {
    float scaled = coord / stepSize;
    float deriv = max(fwidth(scaled), 0.0001);
    float dist = abs(scaled) / deriv;

    float core = 1.0 - smoothstep(corePx * 0.5, corePx, dist);
    float glow = exp(-pow(dist / max(glowPx, 0.5), 2.0) * 2.0);
    return vec2(core, glow);
  }

  void main() {
    vec2 xz = vWorldPosition.xz;

    // Minor lines (1 cm = 10 mm)
    vec3 minorX = gridLineWithGlow(xz.x, uMinorStep, 1.05, 2.0);
    vec3 minorZ = gridLineWithGlow(xz.y, uMinorStep, 1.05, 2.0);
    float minorCore = max(minorX.x, minorZ.x);
    float minorGlow = max(minorX.y, minorZ.y);

    // Major lines (5 cm = 50 mm) - thicker and clearly visible white
    vec3 majorX = gridLineWithGlow(xz.x, uMajorStep, 2.1, 3.8);
    vec3 majorZ = gridLineWithGlow(xz.y, uMajorStep, 2.1, 3.8);
    float majorCore = max(majorX.x, majorZ.x);
    float majorGlow = max(majorX.y, majorZ.y);

    // Secondary blue accent every 10th major line (50 cm = 500 mm)
    float accentStep = uMajorStep * 10.0;
    vec3 blueX = gridLineWithGlow(xz.x, accentStep, 2.3, 4.4);
    vec3 blueZ = gridLineWithGlow(xz.y, accentStep, 2.3, 4.4);
    float blueCore = max(blueX.x, blueZ.x);
    float blueGlow = max(blueX.y, blueZ.y);

    // Primary world center axes (Red = X axis at z==0, Green = Z axis at x==0)
    vec2 xAxis = axisLineWithGlow(xz.y, uMajorStep, 2.3, 4.6);
    vec2 zAxis = axisLineWithGlow(xz.x, uMajorStep, 2.3, 4.6);

    // Distance fade from engine center and camera
    float distFromOrigin = length(xz);
    float distFromCamera = length(xz - uCameraPos.xz);
    float fadeDist = mix(distFromOrigin, distFromCamera, 0.35);
    float distanceFade = 1.0 - smoothstep(uFadeStart, uFadeEnd, fadeDist);

    // Grazing-angle fade to prevent horizon shimmer
    vec3 viewDir = normalize(uCameraPos - vWorldPosition);
    float angleFade = smoothstep(0.03, 0.16, abs(viewDir.y));
    float visibility = distanceFade * angleFade;

    // ~75-80% white emphasis, restrained blue secondary, sparse red/green center axes
    vec3 whiteColor = vec3(0.94, 0.96, 0.99);
    vec3 blueColor = vec3(0.32, 0.65, 0.98);
    vec3 redColor = vec3(0.88, 0.32, 0.34);
    vec3 greenColor = vec3(0.28, 0.78, 0.46);

    float whiteIntensity = max(
      minorCore * 0.22 + minorGlow * 0.05,
      majorCore * 0.62 + majorGlow * 0.14
    );
    float blueIntensity = blueCore * 0.56 + blueGlow * 0.14;
    float redIntensity = xAxis.x * 0.68 + xAxis.y * 0.16;
    float greenIntensity = zAxis.x * 0.68 + zAxis.y * 0.16;

    vec3 color = whiteColor * whiteIntensity;
    color = mix(
      color,
      blueColor * max(whiteIntensity, blueIntensity),
      clamp(blueCore * 0.9 + blueGlow * 0.35, 0.0, 1.0)
    );
    color = mix(
      color,
      redColor * max(whiteIntensity, redIntensity),
      clamp(xAxis.x * 0.95 + xAxis.y * 0.4, 0.0, 1.0)
    );
    color = mix(
      color,
      greenColor * max(whiteIntensity, greenIntensity),
      clamp(zAxis.x * 0.95 + zAxis.y * 0.4, 0.0, 1.0)
    );

    float alpha = max(
      max(whiteIntensity, blueIntensity),
      max(redIntensity, greenIntensity)
    ) * visibility;

    if (alpha <= 0.002) {
      discard;
    }

    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.88));
  }
`;

/**
 * Creates a Blender-inspired horizontal floor grid on the world XZ plane
 * with 5 cm major spacing (in millimeter model scale), thicker glowing lines,
 * dominant white styling (~75-80%), secondary blue accents, and sparse red/green axes.
 */
export function createFloorGrid(): FloorGridController {
  const geometry = new THREE.PlaneGeometry(1, 1);
  geometry.rotateX(-Math.PI / 2);

  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uCameraPos: { value: new THREE.Vector3(4, 2, 6) },
      uMinorStep: { value: 10.0 },
      uMajorStep: { value: 50.0 },
      uFadeStart: { value: 2500.0 },
      uFadeEnd: { value: 9500.0 },
    },
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'BlenderFloorGrid';
  mesh.renderOrder = -1;
  mesh.scale.set(20000, 1, 20000);
  mesh.position.set(0, -1, 0);

  const updateForBounds = (size: THREE.Vector3): void => {
    const maxDimension = Math.max(size.x, size.y, size.z, 0.1);

    // Millimeter-scale CAD/Blender GLBs (e.g., 3160 mm): 5 cm = 50 units major, 1 cm = 10 units minor.
    // Meter-scale fallback (< 200 units): 5 cm = 0.05 units major, 1 cm = 0.01 units minor.
    const isMillimeterScale = maxDimension >= 200;
    const majorStep = isMillimeterScale ? 50.0 : 0.05;
    const minorStep = isMillimeterScale ? 10.0 : 0.01;

    const fadeStart = maxDimension * 1.4;
    const fadeEnd = maxDimension * 5.2;
    const planeExtent = fadeEnd * 2.5;

    material.uniforms.uMinorStep.value = minorStep;
    material.uniforms.uMajorStep.value = majorStep;
    material.uniforms.uFadeStart.value = fadeStart;
    material.uniforms.uFadeEnd.value = fadeEnd;

    mesh.scale.set(planeExtent, 1, planeExtent);
    mesh.position.set(0, -size.y / 2 - maxDimension * 0.01, 0);
  };

  const updateCamera = (cameraPosition: THREE.Vector3): void => {
    material.uniforms.uCameraPos.value.copy(cameraPosition);
  };

  const dispose = (): void => {
    geometry.dispose();
    material.dispose();
  };

  return {
    mesh,
    updateForBounds,
    updateCamera,
    dispose,
  };
}
