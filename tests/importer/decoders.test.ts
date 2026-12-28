// Scanned books keep their pages as fax, JBIG2 or JPEG 2000 pictures. The PDF engine can only draw those with the decoder files
// that travel with the app; without them the pages stay white and there is nothing to read.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const HERE = path.resolve(__dirname, '../../public/engines/pdf'), PACKAGE = path.resolve(__dirname, '../../node_modules/pdfjs-dist');
const folder = (dir: string) => `${path.join(HERE, dir).replace(/\\/g, '/')}/`;

/** A PDF with one picture on its page: 16 × 8 dots, a black block in the middle, packed the way a fax machine does it (group 4). */
function faxPdf(): Uint8Array {
  // first line: 4 white, 8 black, then as the (white) line above; seven lines like the one above them; end of the picture
  const bits = `001${'1011'}${'000101'}1${'111'.repeat(7)}${'000000000001'.repeat(2)}`.replace(/.{1,8}/g, (b) => b.padEnd(8, '0'));
  const data = Uint8Array.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const out: Uint8Array[] = [], at: number[] = [], text = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
  const size = () => out.reduce((n, p) => n + p.length, 0);
  const obj = (head: string, body?: Uint8Array) => { at.push(size()); out.push(text(`${at.length} 0 obj\n${head}\n`)); if (body) out.push(text('stream\n'), body, text('\nendstream\n')); out.push(text('endobj\n')); };
  out.push(text('%PDF-1.4\n'));
  const draw = text('q 160 0 0 80 0 0 cm /P Do Q');
  obj('<< /Type /Catalog /Pages 2 0 R >>');
  obj('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 160 80] /Contents 4 0 R /Resources << /XObject << /P 5 0 R >> >> >>');
  obj(`<< /Length ${draw.length} >>`, draw);
  obj(`<< /Type /XObject /Subtype /Image /Width 16 /Height 8 /BitsPerComponent 1 /ColorSpace /DeviceGray /Filter /CCITTFaxDecode /DecodeParms << /K -1 /Columns 16 /Rows 8 >> /Length ${data.length} >>`, data);
  const xref = size();
  out.push(text(`xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`));
  return Uint8Array.from(out.flatMap((p) => [...p]));
}

/** the dots of the picture, line by line: # = ink */
async function dots(files: Record<string, unknown>): Promise<string[] | null> {
  const lib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = lib.getDocument({ data: faxPdf(), verbosity: 0, ...files } as never);
  try {
    const page = await (await task.promise).getPage(1);
    const list = await page.getOperatorList();
    const at = list.fnArray.findIndex((f) => f === lib.OPS.paintImageXObject || f === lib.OPS.paintImageMaskXObject);
    if (at < 0) return null;
    const pic = await new Promise<{ data?: Uint8Array; width: number; height: number; kind: number } | null>((r) => { page.objs.get(list.argsArray[at][0], r); });
    if (!pic?.data) return null;
    const { data, width, height, kind } = pic, step = kind === lib.ImageKind.RGBA_32BPP ? 4 : 3;
    const dark = (x: number, y: number) => (kind === lib.ImageKind.GRAYSCALE_1BPP ? !((data[y * Math.ceil(width / 8) + (x >> 3)] >> (7 - (x & 7))) & 1) : data[(y * width + x) * step] < 128);
    return Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => (dark(x, y) ? '#' : '.')).join(''));
  } finally { await task.destroy(); }
}

describe('decoders for scanned pages', () => {
  it('a page kept as a fax picture is drawn, not left white', async () => {
    expect(await dots({ wasmUrl: folder('wasm'), iccUrl: folder('iccs'), cMapUrl: folder('cmaps'), cMapPacked: true, standardFontDataUrl: folder('standard_fonts') })).toEqual(Array(8).fill('....########....'));
  });

  it.each(['wasm', 'cmaps', 'standard_fonts', 'iccs'])('the files in "%s" are those of the installed PDF engine', (dir) => {
    const here = fs.readdirSync(path.join(HERE, dir)), there = fs.readdirSync(path.join(PACKAGE, dir));
    // (only scripts inside a PDF need the JavaScript engine, and the app runs none of those)
    expect(there.filter((f) => !/quickjs/i.test(f)).sort()).toEqual([...here].sort());
    for (const f of here) expect(fs.readFileSync(path.join(HERE, dir, f)).equals(fs.readFileSync(path.join(PACKAGE, dir, f))), f).toBe(true);
  });
});
