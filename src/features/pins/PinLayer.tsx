// Pins on the page you're looking at. Each board section and each app page keeps its own pins, so a
// sticker you put on the Study page stays on the Study page.
import { useEffect, useState } from 'react';
import { useSettings } from '@/stores/settingsStore';
import { PinItem } from './PinItem';
import { usePinLocation } from './pins';
import './pins.css';

export function PinLayer() {
  const where = usePinLocation();
  const pins = useSettings((s) => s.settings.pins);
  const [sel, setSel] = useState<string | null>(null);
  const here = pins.filter((p) => p.where === where);

  useEffect(() => {
    if (!sel) return;
    const onDown = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest('.pin')) setSel(null); };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [sel]);
  useEffect(() => { setSel(null); }, [where]);

  if (!here.length) return null;
  return (
    <div className="pin-layer">
      {here.map((p) => <PinItem key={p.uid} pin={p} area={null} base={150} selected={sel === p.uid} onSelect={setSel} />)}
    </div>
  );
}
