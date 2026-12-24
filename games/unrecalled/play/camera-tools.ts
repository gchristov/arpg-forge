import type { CameraLook } from '../../../engine/render/look';
import type { Tunable, TuningAction } from '../../../engine/ui/tuning-panel';

/** Where the camera's look can be read and changed while playing: the game's renderer. */
export interface CameraControl {
  readonly cameraSettings: Readonly<CameraLook>;
  setCamera(changes: Partial<CameraLook>): void;
}

export type CameraSetting = 'pitch' | 'fieldOfView' | 'closeness' | 'portraitCloseness' | 'screenOffset';

/**
 * The camera's sliders, their labels and ranges: how steeply it looks down, its field of view (at 0 it draws without
 * perspective), how close it stands on a wide screen and on one held upright, and how far below the middle of the
 * screen U-7 is framed.
 */
export const CAMERA_SLIDERS: Record<CameraSetting, { label: string; min: number; max: number; step: number }> = {
  pitch: { label: 'pitch°', min: 30, max: 80, step: 1 },
  fieldOfView: { label: 'field of view°', min: 0, max: 60, step: 1 },
  closeness: { label: 'closeness', min: 0.5, max: 5, step: 0.05 },
  portraitCloseness: { label: 'closeness upright', min: 0.5, max: 5, step: 0.05 },
  screenOffset: { label: 'screen offset px', min: 0, max: 160, step: 2 },
};

const SETTINGS = Object.keys(CAMERA_SLIDERS) as CameraSetting[];

/**
 * The Tools panel's Camera sliders, each changing only its own setting live through `control`, and its Reset camera
 * button, back to the camera as it was when they were made: the game's own, with any `?pitch`, `?fov` or `?closeness`
 * the page was opened with. Nothing is kept on the device: every load starts from the page's own camera.
 */
export class CameraTools {
  private readonly own: Partial<CameraLook>;

  constructor(private readonly control: CameraControl) {
    const { pitch, fieldOfView, closeness, portrait, screenOffset } = control.cameraSettings;
    this.own = { pitch, fieldOfView, closeness, portrait: portrait && { ...portrait }, screenOffset };
  }

  /** The sliders, under Camera. */
  tunables(): Tunable[] {
    return SETTINGS.map((setting) => ({
      ...CAMERA_SLIDERS[setting],
      group: 'Camera',
      get: () => this.values()[setting],
      set: (value: number) => this.apply(setting, value),
      ...(setting === 'fieldOfView' ? { format: (value: number) => (value > 0 ? String(value) : 'flat') } : {}),
    }));
  }

  reset(): TuningAction {
    return {
      label: 'Reset camera',
      run: () => this.control.setCamera({ ...this.own, portrait: this.own.portrait && { ...this.own.portrait } }),
    };
  }

  /** What each slider is set to now. */
  values(): Record<CameraSetting, number> {
    const camera = this.control.cameraSettings;
    const closeness = camera.closeness ?? 1;
    return {
      pitch: camera.pitch,
      fieldOfView: camera.fieldOfView ?? 0,
      closeness,
      portraitCloseness: camera.portrait?.closeness ?? closeness,
      screenOffset: camera.screenOffset,
    };
  }

  private apply(setting: CameraSetting, value: number): void {
    if (setting === 'portraitCloseness') {
      this.control.setCamera({ portrait: { ...this.control.cameraSettings.portrait, closeness: value } });
    } else {
      this.control.setCamera({ [setting]: value });
    }
  }
}
