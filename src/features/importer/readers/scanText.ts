// From read pages to paragraphs, for pictures and photos (books go through pdf.ts, which also knows about chapters).
import type { Block } from '../types';
import { linesToParas, markOutline, type Line } from '../layout';
import { parasToUnits, type Para } from '../structure';
import { letterCount } from '../textKit';
import { plainCuts } from '@/utils/cuts';
import { ScanStats, finishScan, readScanPage, type PageScan, type ScanPage } from './scan';

/** A page of handwriting or a drawing gives letters that form no words: such a page is only shown as a picture. */
export function readable(s: PageScan, p: ScanPage): boolean {
  const words = s.rows.flatMap((r) => r.words);
  const letters = words.reduce((n, w) => n + letterCount(w.text), 0);
  const sure = words.reduce((n, w) => n + letterCount(w.text) * w.conf, 0) / Math.max(1, letters);
  const kept = p.lines.reduce((n, l) => n + letterCount(plainCuts(l.text)), 0);
  return kept >= 12 && sure >= 45 && kept >= letters * 0.3;
}

/** Places on a page that was turned to be read are not places in the file: its cut-outs become letters. */
export function withoutCuts(lines: Line[]): Line[] {
  return lines.filter((l) => !l.pic).map((l) => ({ ...l, text: plainCuts(l.text), cells: l.cells.map((c) => ({ ...c, text: plainCuts(c.text) })), segs: l.segs?.map((c) => ({ ...c, text: plainCuts(c.text) })) }));
}

export function scansToUnits(scans: PageScan[], opts: { cuts: boolean }): Map<number, { blocks: Block[] }> {
  const stats = new ScanStats();
  scans.forEach((s) => stats.add(s));
  const pages = scans.map((s) => ({ s, p: readScanPage(s, stats) }));
  const good = pages.filter(({ s, p }) => readable(s, p)).map(({ s, p }) => ({ ...p, lines: opts.cuts && !s.turned ? p.lines : withoutCuts(p.lines) }));
  finishScan(good);
  const paras: Para[] = linesToParas(good.flatMap((p) => p.lines));
  for (const p of good) for (const n of linesToParas(p.notes)) paras.push({ ...n, unit: p.page, note: true });
  markOutline(paras);
  const by = parasToUnits(paras);
  return new Map(scans.map((s) => [s.page, { blocks: by.get(s.page) ?? [] }]));
}
