import { describe, expect, it } from 'vitest';
import type { CameraLook } from '../../../engine/render/look';
import { CameraTools, type CameraControl } from './camera-tools';

const OWN: CameraLook = {
  pitch: 50, fieldOfView: 32, closeness: 2.2, portrait: { closeness: 1.65 },
  screenOffset: 24, follow: 7, zoom: { screen: 430, range: [0.78, 1.3] }, shake: { pixels: 10, decay: 1.6, rate: 60 },
};

/** A renderer's camera without a renderer, counting the changes it's given. */
function renderer(): CameraControl & { changes: number } {
  const cameraSettings = { ...OWN };
  const control = {
    cameraSettings,
    changes: 0,
    setCamera: (changes: Partial<CameraLook>) => {
      Object.assign(cameraSettings, changes);
      control.changes++;
    },
  };
  return control;
}

const slider = (tools: CameraTools, label: string) => tools.tunables().find((t) => t.label === label)!;

describe('the camera tools', () => {
  it('show the camera as the game frames it, under Camera', () => {
    const tools = new CameraTools(renderer(), OWN);
    expect(tools.tunables().every((t) => t.group === 'Camera')).toBe(true);
    expect(tools.values()).toEqual({ pitch: 50, fieldOfView: 32, closeness: 2.2, portraitCloseness: 1.65, screenOffset: 24 });
  });

  it('change the camera live', () => {
    const camera = renderer();
    const tools = new CameraTools(camera, OWN);
    slider(tools, 'pitch°').set(70);
    slider(tools, 'closeness upright').set(1.2);
    slider(tools, 'field of view°').set(0);
    expect(camera.cameraSettings).toMatchObject({ pitch: 70, fieldOfView: 0, closeness: 2.2, portrait: { closeness: 1.2 } });
    expect(slider(tools, 'field of view°').format!(0)).toBe('flat');
  });

  it("goes back to the game's own camera on Reset", () => {
    const camera = renderer();
    const tools = new CameraTools(camera, OWN);
    slider(tools, 'pitch°').set(70);
    slider(tools, 'screen offset px').set(100);
    tools.reset().run();
    expect(tools.values()).toEqual({ pitch: 50, fieldOfView: 32, closeness: 2.2, portraitCloseness: 1.65, screenOffset: 24 });
  });

  it('leave the camera alone as they are made', () => {
    const camera = renderer();
    new CameraTools(camera, OWN);
    expect(camera.changes).toBe(0);
  });
});
