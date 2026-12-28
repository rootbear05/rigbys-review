// Android back button / back gesture (Capacitor only): close what's open before leaving the app.
//   an open pin tray or popup → close it (Escape), an open app → back to the board,
//   another board section → Today, Today → send the app to the background (progress is saved first).
import { isCapacitor } from './platform';
import { useShell } from '@/stores/shellStore';
import { flush } from '@/database/db';

export async function initMobileBack() {
  if (!isCapacitor()) return;
  const { App } = await import('@capacitor/app');
  await App.addListener('backButton', () => {
    const popup = document.querySelector('.hud-pin-pop, .vn-log, [role="dialog"].modal, .modal-backdrop');
    if (popup) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); (document.querySelector('.hud-pin-pop [aria-label="Close"]') as HTMLElement | null)?.click(); return; }
    const shell = useShell.getState();
    if (shell.focus) { shell.closeApp(); return; }
    if (shell.page !== 'today') { shell.setPage('today'); return; }
    void flush().finally(() => App.minimizeApp());
  });
}
