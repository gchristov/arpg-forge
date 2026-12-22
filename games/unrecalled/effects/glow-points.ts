import * as THREE from 'three';

/**
 * Soft round glows, any number of them in one draw: each a disc of light facing the camera, white-hot at its middle,
 * in its colour further out and fading to nothing at its edge, adding its light to what's behind it. Each is drawn
 * half its size nearer the camera than where it is, so the body it sits on doesn't cut it in half. Filled afresh each
 * frame: `begin`, `add` each glow, then `end`.
 */
export class GlowPoints {
  private readonly positions: Float32Array;
  private readonly sizes: Float32Array;
  private readonly strengths: Float32Array;
  private readonly geometry = new THREE.BufferGeometry();
  private readonly bufferSize = new THREE.Vector2();
  private count = 0;

  /** `world` is what they're drawn in, such as the game's renderer; at most `capacity` show at once. */
  constructor(world: { add(object: THREE.Object3D): void }, colour: number, private readonly capacity: number) {
    this.positions = new Float32Array(capacity * 3);
    this.sizes = new Float32Array(capacity);
    this.strengths = new Float32Array(capacity);
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('size', new THREE.BufferAttribute(this.sizes, 1).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('strength', new THREE.BufferAttribute(this.strengths, 1).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setDrawRange(0, 0);
    const uniforms = { colour: { value: new THREE.Color(colour) }, pixelsPerTile: { value: 1 }, perspective: { value: 1 } };
    const material = new THREE.ShaderMaterial({
      uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(this.geometry, material);
    points.frustumCulled = false;
    // A tile's size on screen, in the drawing buffer's pixels, at a distance of one tile from the camera.
    points.onBeforeRender = (renderer, _scene, camera) => {
      renderer.getDrawingBufferSize(this.bufferSize);
      uniforms.pixelsPerTile.value = (this.bufferSize.y / 2) * camera.projectionMatrix.elements[5]!;
      uniforms.perspective.value = (camera as THREE.PerspectiveCamera).isPerspectiveCamera ? 1 : 0;
    };
    world.add(points);
  }

  begin(): void {
    this.count = 0;
  }

  /** A glow `size` tiles across at (`x`, `y`), `h` tiles up, `strength` times as bright as its own. */
  add(x: number, y: number, h: number, size: number, strength: number): void {
    if (this.count >= this.capacity) return;
    const i = this.count++;
    this.positions[i * 3] = x;
    this.positions[i * 3 + 1] = h;
    this.positions[i * 3 + 2] = y;
    this.sizes[i] = size;
    this.strengths[i] = strength;
  }

  end(): void {
    this.geometry.setDrawRange(0, this.count);
    if (this.count === 0) return;
    for (const name of ['position', 'size', 'strength']) {
      const attribute = this.geometry.getAttribute(name) as THREE.BufferAttribute;
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, this.count * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }
}

const VERTEX = /* glsl */ `
attribute float size;
attribute float strength;
uniform float pixelsPerTile;
uniform float perspective;
varying float vStrength;
void main() {
  vStrength = strength;
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  view.z += size * 0.5;
  gl_Position = projectionMatrix * view;
  gl_PointSize = size * pixelsPerTile / mix(1.0, -view.z, perspective);
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 colour;
varying float vStrength;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d >= 1.0) discard;
  float fall = 1.0 - d;
  float light = fall * fall * vStrength;
  vec3 hot = mix(colour, vec3(1.0), smoothstep(0.5, 0.0, d) * 0.45);
  gl_FragColor = vec4(hot * light, 1.0);
  #include <colorspace_fragment>
}
`;
