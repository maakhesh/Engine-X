import * as THREE from 'three';

interface MaterialPreset {
  color: number;
  metalness: number;
  roughness: number;
  emissive?: number;
  emissiveIntensity?: number;
}

const PRESETS = {
  // Structural: metallic titanium & graphite
  structuralGraphite: {
    color: 0x2c333f,
    metalness: 0.62,
    roughness: 0.44,
  },
  structuralTitanium: {
    color: 0x5c6776,
    metalness: 0.8,
    roughness: 0.32,
  },
  // Mechanical rotating / core stages: electric blue & cyan
  electricBlueAlloy: {
    color: 0x26598a,
    metalness: 0.82,
    roughness: 0.28,
    emissive: 0x0b3a66,
    emissiveIntensity: 0.14,
  },
  cyanTitanium: {
    color: 0x2d748c,
    metalness: 0.84,
    roughness: 0.26,
    emissive: 0x0e4d63,
    emissiveIntensity: 0.16,
  },
  // Secondary assemblies: deep violet & subtle purple
  deepVioletAlloy: {
    color: 0x4b3c70,
    metalness: 0.74,
    roughness: 0.36,
    emissive: 0x241740,
    emissiveIntensity: 0.1,
  },
  mutedPurpleSteel: {
    color: 0x5c4b7d,
    metalness: 0.78,
    roughness: 0.32,
  },
  // Precision / technical details: teal & restrained green
  technicalTeal: {
    color: 0x275e63,
    metalness: 0.68,
    roughness: 0.38,
    emissive: 0x0c383b,
    emissiveIntensity: 0.12,
  },
  restrainedEmerald: {
    color: 0x2b6150,
    metalness: 0.64,
    roughness: 0.4,
    emissive: 0x0e3b2c,
    emissiveIntensity: 0.12,
  },
  // Hot-section & fuel/ignition contrast: subtle orange / amber-red
  hotSectionAmber: {
    color: 0x7d4c33,
    metalness: 0.8,
    roughness: 0.34,
    emissive: 0x4a1d0b,
    emissiveIntensity: 0.14,
  },
  ignitionCrimson: {
    color: 0x7a3438,
    metalness: 0.72,
    roughness: 0.38,
    emissive: 0x471115,
    emissiveIntensity: 0.16,
  },
} as const satisfies Record<string, MaterialPreset>;

const FALLBACK_CYCLE: readonly MaterialPreset[] = [
  PRESETS.structuralTitanium,
  PRESETS.electricBlueAlloy,
  PRESETS.deepVioletAlloy,
  PRESETS.technicalTeal,
];

function selectPresetForName(name: string, meshIndex: number): MaterialPreset {
  const lower = name.toLowerCase();

  // Electric blue & cyan for primary rotating/mechanical stages
  if (lower.includes('spinner') || lower.includes('fan-disk')) {
    return PRESETS.cyanTitanium;
  }
  if (
    lower.includes('fan-blade') ||
    lower.includes('rotor') ||
    lower.includes('high-pressure-shaft') ||
    lower.includes('low-pressure-shaft')
  ) {
    return PRESETS.electricBlueAlloy;
  }

  // Deep violet & subtle purple for secondary stator/gearbox/drive assemblies
  if (
    lower.includes('stator') ||
    lower.includes('guide-vane') ||
    lower.includes('gearbox') ||
    lower.includes('radial-drive')
  ) {
    return lower.includes('gearbox')
      ? PRESETS.deepVioletAlloy
      : PRESETS.mutedPurpleSteel;
  }

  // Teal & restrained green for precision electronics, bearings & combustor liners
  if (
    lower.includes('fadec') ||
    lower.includes('bearing') ||
    lower.includes('liner')
  ) {
    return lower.includes('fadec')
      ? PRESETS.restrainedEmerald
      : PRESETS.technicalTeal;
  }

  // Small orange/red accents for fuel, ignition & hot-section turbine/exhaust
  if (lower.includes('igniter') || lower.includes('fuel-nozzle')) {
    return PRESETS.ignitionCrimson;
  }
  if (
    lower.includes('combust') ||
    lower.includes('exhaust') ||
    lower.includes('nozzle') ||
    lower.includes('plug')
  ) {
    return PRESETS.hotSectionAmber;
  }

  // Structural titanium & graphite for outer cases, cowls, mounts & frames
  if (
    lower.includes('cowl') ||
    lower.includes('door') ||
    lower.includes('mount')
  ) {
    return PRESETS.structuralGraphite;
  }
  if (
    lower.includes('case') ||
    lower.includes('frame') ||
    lower.includes('inlet') ||
    lower.includes('reverser')
  ) {
    return PRESETS.structuralTitanium;
  }

  return FALLBACK_CYCLE[meshIndex % FALLBACK_CYCLE.length];
}

function isDefaultBrightMaterial(material: THREE.Material): boolean {
  if (!(material instanceof THREE.MeshStandardMaterial)) {
    return false;
  }
  if (material.map) {
    return false;
  }
  const { r, g, b } = material.color;
  return r > 0.85 && g > 0.85 && b > 0.85;
}

/**
 * Replaces untextured default pure-white GLB materials with a futuristic
 * sci-fi engineering palette per component, preserving all meshes, hierarchy, and geometry.
 */
export function applyIndustrialMaterials(root: THREE.Object3D): void {
  let meshIndex = 0;

  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) {
      return;
    }

    const currentIndex = meshIndex;
    meshIndex += 1;

    const existing = object.material;
    const materials = Array.isArray(existing) ? existing : [existing];

    const updated = materials.map((mat) => {
      if (!mat || !isDefaultBrightMaterial(mat)) {
        return mat;
      }

      const preset = selectPresetForName(object.name, currentIndex);
      const next = new THREE.MeshStandardMaterial({
        name: `${object.name || 'component'}-scifi`,
        color: preset.color,
        metalness: preset.metalness,
        roughness: preset.roughness,
        emissive: preset.emissive ?? 0x000000,
        emissiveIntensity: preset.emissiveIntensity ?? 0,
        envMapIntensity: 0.95,
      });

      mat.dispose();
      return next;
    });

    object.material = Array.isArray(existing) ? updated : updated[0];
  });
}
