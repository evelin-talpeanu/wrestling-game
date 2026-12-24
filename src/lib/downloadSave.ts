import { weekOfDay } from '@/engine/calendar';
import { useGameStore } from '@/store/gameStore';

/** Descarcă salvarea curentă ca fișier .json. */
export function downloadSave(): void {
  const { exportSave, currentDay } = useGameStore.getState();
  const url = URL.createObjectURL(new Blob([exportSave()], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `wrestling-save-week-${weekOfDay(currentDay)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
