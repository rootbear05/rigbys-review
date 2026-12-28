// Stickers are pins now (features/pins). This keeps the store's "Stick on screen" button working:
// it sticks the sticker on the board page behind the store.
import { useShell } from '@/stores/shellStore';
import { placePin, MAX_PINS } from '@/features/pins/pins';

export const MAX_STICKERS = MAX_PINS;

export function placeSticker(artId: string): boolean {
  return !!placePin({ kind: 'sticker', id: artId, where: `board:${useShell.getState().page}` });
}
