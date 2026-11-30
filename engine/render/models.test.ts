import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModelLibrary } from './models';

const EMPTY_SCENE = `data:model/gltf+json,${encodeURIComponent(JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [] }] }))}`;
const BROKEN = 'data:model/gltf-binary;base64,AAAA';

/** The loader reports progress with the browser's `ProgressEvent`, which Node lacks. */
class ProgressEvent extends Event {
  constructor(type: string, init: { lengthComputable?: boolean; loaded?: number; total?: number } = {}) {
    super(type);
    Object.assign(this, init);
  }
}

describe('ModelLibrary', () => {
  beforeEach(() => vi.stubGlobal('ProgressEvent', ProgressEvent));
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('knows when loading has finished, with only the models that loaded', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const library = new ModelLibrary();
    const loading = library.load({ fine: EMPTY_SCENE, broken: BROKEN });
    expect(library.loaded).toBe(false);
    await loading;
    expect(library.loaded).toBe(true);
    expect(library.get('fine')).toBeDefined();
    expect(library.get('broken')).toBeUndefined();
  });

  it('logs nothing while loading, then an error once for each model that failed or was never listed', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const library = new ModelLibrary();
    const loading = library.load({ fine: EMPTY_SCENE, broken: BROKEN });
    expect(library.get('unlisted')).toBeUndefined();
    expect(errors).not.toHaveBeenCalled();
    await loading;
    expect(errors).toHaveBeenCalledTimes(1);
    expect(errors.mock.calls[0]![0]).toContain('broken');
    library.get('fine');
    library.get('broken');
    library.instantiate('broken');
    expect(errors).toHaveBeenCalledTimes(1);
    library.get('unlisted');
    library.instantiate('unlisted');
    expect(errors).toHaveBeenCalledTimes(2);
    expect(errors.mock.calls[1]![0]).toContain('unlisted');
  });
});
