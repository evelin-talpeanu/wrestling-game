import { create } from 'zustand';

/**
 * Starea salvării automate (nu se salvează): `failed` devine true când browserul refuză scrierea
 * (memorie plină sau blocată) și revine la false la următoarea salvare reușită.
 */
export const useSaveStatus = create<{ failed: boolean }>()(() => ({ failed: false }));

/** Scrie în localStorage fără să arunce; rezultatul ajunge în `useSaveStatus`, ca interfața să avertizeze jucătorul. */
export function writeSave(name: string, text: string): void {
  let failed = false;
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(name, text);
  } catch (err) {
    failed = true;
    console.warn('Could not save the game:', err);
  }
  if (useSaveStatus.getState().failed !== failed) useSaveStatus.setState({ failed });
}
