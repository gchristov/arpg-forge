import * as THREE from 'three';

let texture: THREE.Texture | null = null;

/**
 * Link's glow: a sprite material of a soft round glow, white at its middle and fading to nothing at its edge, tinted by
 * `colour`, adding its light to what's behind it and left out of tone mapping so it can burn bright. Every glow shares
 * one texture.
 */
export function softGlow(colour: number): THREE.SpriteMaterial {
  texture ??= glowTexture();
  return new THREE.SpriteMaterial({
    color: colour, map: texture, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending,
  });
}

function glowTexture(): THREE.Texture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const gradient = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.18, 'rgba(255,255,255,0.95)');
  gradient.addColorStop(0.45, 'rgba(255,255,255,0.35)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, size, size);
  const made = new THREE.CanvasTexture(canvas);
  made.colorSpace = THREE.SRGBColorSpace;
  return made;
}
