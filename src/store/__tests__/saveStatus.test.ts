import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSaveStatus, writeSave } from '../saveStatus';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  useSaveStatus.setState({ failed: false });
});

describe('writeSave', () => {
  it('reports a refused write without throwing, and clears after the next good save', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const setItem = vi.fn((_key: string, _value: string): void => {
      throw new Error('QuotaExceededError');
    });
    vi.stubGlobal('localStorage', { setItem });
    expect(() => writeSave('k', 'v')).not.toThrow();
    expect(useSaveStatus.getState().failed).toBe(true);
    expect(warn).toHaveBeenCalledOnce();

    setItem.mockImplementation(() => {});
    writeSave('k', 'v2');
    expect(setItem).toHaveBeenLastCalledWith('k', 'v2');
    expect(useSaveStatus.getState().failed).toBe(false);
  });
});
