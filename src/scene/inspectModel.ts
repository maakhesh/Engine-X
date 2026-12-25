import * as THREE from 'three';
import type { ModelSummary } from '../types/engine';

interface HierarchyEntry {
  depth: number;
  name: string;
  type: string;
  isMesh: boolean;
  childCount: number;
}

/**
 * Traverses the loaded GLB hierarchy strictly read-only.
 * Logs object names, types, mesh counts, and dimensions to the browser console
 * without modifying any meshes, materials, transforms, or hierarchy.
 */
export function inspectModel(
  root: THREE.Object3D,
  modelUrl: string,
  size: THREE.Vector3,
): ModelSummary {
  let totalObjects = 0;
  let meshCount = 0;
  let groupCount = 0;
  const uniqueMaterials = new Set<THREE.Material>();
  const hierarchyEntries: HierarchyEntry[] = [];
  const treeLines: string[] = [];

  const visit = (object: THREE.Object3D, depth: number): void => {
    totalObjects += 1;

    const isMesh = object instanceof THREE.Mesh;
    if (isMesh) {
      meshCount += 1;
      const materials = Array.isArray(object.material)
        ? object.material
        : [object.material];
      for (const material of materials) {
        if (material) {
          uniqueMaterials.add(material);
        }
      }
    }

    if (object instanceof THREE.Group) {
      groupCount += 1;
    }

    const displayName = object.name || '(unnamed)';
    const indent = '  '.repeat(depth);
    const meshTag = isMesh ? ' [mesh]' : '';

    hierarchyEntries.push({
      depth,
      name: displayName,
      type: object.type,
      isMesh,
      childCount: object.children.length,
    });

    treeLines.push(`${indent}- ${displayName} (${object.type})${meshTag}`);

    for (const child of object.children) {
      visit(child, depth + 1);
    }
  };

  visit(root, 0);

  const summary: ModelSummary = {
    modelUrl,
    totalObjects,
    meshCount,
    groupCount,
    uniqueMaterialCount: uniqueMaterials.size,
    dimensions: {
      x: Number(size.x.toFixed(3)),
      y: Number(size.y.toFixed(3)),
      z: Number(size.z.toFixed(3)),
    },
  };

  console.group(`[Engine Explorer] Loaded model inspection: ${modelUrl}`);
  console.table({
    'Total objects': summary.totalObjects,
    'Mesh count': summary.meshCount,
    'Group count': summary.groupCount,
    'Unique materials': summary.uniqueMaterialCount,
    'Size X': summary.dimensions.x,
    'Size Y': summary.dimensions.y,
    'Size Z': summary.dimensions.z,
  });

  console.log(`Hierarchy tree (${totalObjects} objects):\n${treeLines.join('\n')}`);

  if (hierarchyEntries.length <= 500) {
    console.table(hierarchyEntries);
  } else {
    console.log(
      `Object list (${hierarchyEntries.length} entries; table omitted for performance):`,
      hierarchyEntries,
    );
  }
  console.groupEnd();

  return summary;
}
