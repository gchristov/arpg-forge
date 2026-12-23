import type { Platform } from '../../../engine/platform/platform';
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

/** Where the camera's settings are kept on the device, as JSON, once a slider has moved. */
export const CAMERA_SAVED_AS = 'debug.camera';

/**
 * The Tools panel's Camera sliders, changing the camera live through `control`, and its Reset camera button, back to
 * `own`, the game's own camera look. What the sliders are set to is kept on the device as they move and applied as
 * soon as the tools are made, before play starts; Reset forgets it.
 */
export class CameraTools {
  constructor(
    private readonly control: CameraControl,
    private readonly own: CameraLook,
    private readonly platform: Platform,
  ) {
    const kept = this.kept();
    if (kept) this.apply(kept);
  }

  /** The sliders, under Camera. */
  tunables(): Tunable[] {
    return SETTINGS.map((setting) => ({
      ...CAMERA_SLIDERS[setting],
      group: 'Camera',
      get: () => this.values()[setting],
      set: (value: number) => {
        this.apply({ ...this.values(), [setting]: value });
        this.platform.save(CAMERA_SAVED_AS, JSON.stringify(this.values()));
      },
      ...(setting === 'fieldOfView' ? { format: (value: number) => (value > 0 ? String(value) : 'flat') } : {}),
    }));
  }

  reset(): TuningAction {
    return {
      label: 'Reset camera',
      run: () => {
        const { pitch, fieldOfView, closeness, portrait, screenOffset } = this.own;
        this.control.setCamera({ pitch, fieldOfView, closeness, portrait, screenOffset });
        this.platform.save(CAMERA_SAVED_AS, '{}');
      },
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

  private apply(values: Partial<Record<CameraSetting, number>>): void {
    const { portraitCloseness, ...rest } = values;
    const portrait = portraitCloseness === undefined ? {} : { portrait: { ...this.control.cameraSettings.portrait, closeness: portraitCloseness } };
    this.control.setCamera({ ...rest, ...portrait });
  }

  /** The settings kept on the device, each within its slider's range, or null with none. */
  private kept(): Partial<Record<CameraSetting, number>> | null {
    let saved: unknown;
    try {
      saved = JSON.parse(this.platform.load(CAMERA_SAVED_AS) ?? 'null');
    } catch {
      return null;
    }
    if (!saved || typeof saved !== 'object') return null;
    const kept: Partial<Record<CameraSetting, number>> = {};
    for (const setting of SETTINGS) {
      const value = (saved as Record<string, unknown>)[setting];
      const { min, max } = CAMERA_SLIDERS[setting];
      if (typeof value === 'number' && Number.isFinite(value)) kept[setting] = Math.min(max, Math.max(min, value));
    }
    return Object.keys(kept).length ? kept : null;
  }
}
