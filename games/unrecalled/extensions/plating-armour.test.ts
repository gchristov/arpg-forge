import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { platingArmour, type PlatingArmourLook } from './plating-armour';

const LOOK: PlatingArmourLook = {
  materials: ['Metal'],
  gaps: { materials: ['Gap'], colour: 0x0b0d10, glow: 0x3ac8ff, glowStrength: 0.5 },
  colour: 0x2c3036, metalness: 0.3, roughness: 0.7,
  rim: { colour: 0xffffff, strength: 0.2, power: 3 },
  cracks: {
    cellsAcross: 8, share: 0.5, origin: 0.7, reach: 0.6, width: [0.04, 0.1], colour: 0, glow: 0xffffff, glowStrength: 1, flakeFrom: 0.6, flakeShare: 0.3,
  },
  seconds: 0.2,
  offSeconds: 0.1,
  gleam: { colour: 0xffffff, strength: 1, seconds: 0.5 },
};

function model(): { model: THREE.Group; metal: THREE.MeshStandardMaterial; gap: THREE.MeshStandardMaterial; glass: THREE.MeshStandardMaterial } {
  const metal = new THREE.MeshStandardMaterial({ name: 'Metal', color: 0xaaaaaa, metalness: 1, roughness: 0.2 });
  const gap = new THREE.MeshStandardMaterial({ name: 'Gap', color: 0x111111 });
  const glass = new THREE.MeshStandardMaterial({ name: 'Glass' });
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), metal), new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), gap));
  group.add(new THREE.Mesh(new THREE.BoxGeometry(), glass));
  return { model: group, metal, gap, glass };
}

/** What the coat's shader would read of `material`, by compiling it as a renderer would. */
function compiled(material: THREE.Material): { uniforms: Record<string, THREE.IUniform>; fragmentShader: string } {
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: '#include <common>\n#include <begin_vertex>',
    fragmentShader: '#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>\n#include <emissivemap_fragment>',
  };
  material.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
  return shader;
}

describe('platingArmour', () => {
  it('coats only the materials it names, with nothing showing until plating is worn', () => {
    const { model: hero, metal, glass } = model();
    const armour = platingArmour(LOOK);
    armour.dress(hero);
    armour.draw(false, 0, 1 / 60);
    expect(compiled(metal).fragmentShader).toContain('coatMarks');
    expect(compiled(metal).uniforms.coatArmour!.value).toBe(0);
    expect(compiled(glass).fragmentShader).not.toContain('coatMarks');
  });

  it('coats the gaps between armour plates apart from the chrome, lit faintly, so the plates still read under it', () => {
    const { model: hero, metal, gap } = model();
    const armour = platingArmour(LOOK);
    armour.dress(hero);
    armour.draw(true, 1, 1);
    const [chrome, gaps] = [compiled(metal).uniforms, compiled(gap).uniforms];
    expect((gaps.coatColour!.value as THREE.Color).getHex()).toBe(LOOK.gaps.colour);
    expect((chrome.coatColour!.value as THREE.Color).getHex()).toBe(LOOK.colour);
    expect((gaps.coatShine!.value as THREE.Color).getHex()).not.toBe(0);
    expect((chrome.coatShine!.value as THREE.Color).getHex()).toBe(0);
    expect(gaps.coatArmour!.value).toBe(1);
    // One bounds for both, so the cracks run on across the gaps.
    expect(gaps.coatCrackOrigin!.value).toEqual(chrome.coatCrackOrigin!.value);
  });

  it('eases on as plating is worn and off once it breaks', () => {
    const { model: hero, metal } = model();
    const armour = platingArmour(LOOK);
    armour.dress(hero);
    armour.draw(true, 1, 0.1);
    const on = compiled(metal).uniforms.coatArmour!.value as number;
    expect(on).toBeGreaterThan(0);
    armour.draw(true, 1, 1);
    expect(compiled(metal).uniforms.coatArmour!.value).toBe(1);
    armour.draw(false, 0, 1);
    expect(compiled(metal).uniforms.coatArmour!.value).toBe(0);
  });

  it('comes off over its own time, quicker than it goes on', () => {
    const { model: hero, metal } = model();
    const armour = platingArmour(LOOK);
    armour.dress(hero);
    armour.draw(true, 1, LOOK.seconds / 2);
    const goneOn = compiled(metal).uniforms.coatArmour!.value as number;
    armour.draw(true, 1, 1);
    armour.draw(false, 0, LOOK.seconds / 2);
    const goneOff = 1 - (compiled(metal).uniforms.coatArmour!.value as number);
    expect(goneOff).toBeGreaterThan(goneOn);
  });

  it('keeps the wear it last had as it comes off, so broken armour goes cracked', () => {
    const { model: hero, metal } = model();
    const armour = platingArmour(LOOK);
    armour.dress(hero);
    armour.draw(true, 0.1, 1);
    const worn = compiled(metal).uniforms.coatWear!.value as number;
    expect(worn).toBeGreaterThan(0);
    armour.draw(false, 0, 0.05);
    expect(compiled(metal).uniforms.coatWear!.value).toBe(worn);
  });

  it('goes cracked as it comes off when broken whole in one blow', () => {
    const { model: hero, metal } = model();
    const armour = platingArmour(LOOK);
    armour.dress(hero);
    armour.draw(true, 1, 1);
    armour.broke();
    armour.draw(false, 0, 0.05);
    const { uniforms } = compiled(metal);
    expect(uniforms.coatArmour!.value).toBeGreaterThan(0);
    expect(uniforms.coatWear!.value).toBe(1);
    expect(uniforms.coatFlake!.value).toBe(LOOK.cracks.flakeShare);
  });

  it('takes a change to its look\'s metalness, roughness and rim from the next frame, so they can be tuned live', () => {
    const { model: hero, metal } = model();
    const look = structuredClone(LOOK);
    const armour = platingArmour(look);
    armour.dress(hero);
    look.metalness = 0.9;
    look.roughness = 0.25;
    look.rim.strength = 0;
    armour.draw(true, 1, 1 / 60);
    const { uniforms } = compiled(metal);
    expect([uniforms.coatMetalness!.value, uniforms.coatRoughness!.value]).toEqual([0.9, 0.25]);
    expect((uniforms.coatRim!.value as THREE.Color).getHex()).toBe(0);
  });

  it('stays on its materials after something else, such as the light map, changes how they compile', () => {
    const { model: hero, metal } = model();
    const armour = platingArmour(LOOK);
    armour.dress(hero);
    armour.draw(true, 1, 1);
    metal.onBeforeCompile = (shader) => {
      shader.fragmentShader += '\n// lit';
    };
    armour.draw(true, 1, 1 / 60);
    const shader = compiled(metal);
    expect(shader.fragmentShader).toContain('// lit');
    expect(shader.fragmentShader).toContain('coatMarks');
  });
});
