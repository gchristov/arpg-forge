import * as THREE from 'three';

/** What a model costs to draw on its own: its triangles, its draw calls (a mesh per material) and its materials by name. */
export interface ModelStats {
  triangles: number;
  drawCalls: number;
  materials: string[];
}

export function modelStats(model: THREE.Object3D): ModelStats {
  let triangles = 0;
  let drawCalls = 0;
  const materials = new Set<string>();
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const geometry = o.geometry as THREE.BufferGeometry;
    const corners = geometry.index?.count ?? geometry.getAttribute('position')?.count ?? 0;
    triangles += corners / 3;
    const own = [o.material].flat() as THREE.Material[];
    drawCalls += Array.isArray(o.material) ? Math.max(1, geometry.groups.length) : 1;
    for (const material of own) materials.add(material.name || '(unnamed)');
  });
  return { triangles: Math.round(triangles), drawCalls, materials: [...materials].sort() };
}
