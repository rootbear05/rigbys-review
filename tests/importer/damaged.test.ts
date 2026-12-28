// Files with missing or broken parts: what can still be read is read, the rest is said in a clear sentence, and nothing hangs.
import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { isOle, oleNames, openOle } from '@/features/importer/ole';
import { readFile } from '@/features/importer/read';
import { usePdfLib } from '@/features/importer/readers/pdf';
import { CannotRead } from '@/features/importer/types';
import { DAMAGED, openZip } from '@/features/importer/zip';
import { rng } from '@/utils';
import { breakPart, browserParts, bytes, lines, pdfOf, zipOf } from './helpers';

beforeAll(async () => { browserParts(); usePdfLib(await import('pdfjs-dist/legacy/build/pdf.mjs') as never); });
const fixture = (n: string) => new Uint8Array(fs.readFileSync(path.join(__dirname, 'fixtures', n)));
const error = async (name: string, data: Uint8Array) => { try { await readFile(name, data); } catch (e) { return e as Error; } return null; };

const chapter = (t: string) => `<html xmlns="http://www.w3.org/1999/xhtml"><body><h1>${t}</h1><p>${t} is explained in this chapter with enough words to count as a real part of the book for a student who reads it.</p></body></html>`;
const book = () => zipOf({
  mimetype: 'application/epub+zip',
  'META-INF/container.xml': '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>',
  'OPS/book.opf': '<package xmlns="http://www.idpf.org/2007/opf"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Rocks</dc:title></metadata><manifest><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/><item id="b" href="b.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>',
  'OPS/a.xhtml': chapter('Igneous Rock'),
  'OPS/b.xhtml': chapter('Marble'),
});

describe('a broken part inside a packed file', () => {
  it('costs only that part, and the student is told', async () => {
    const { doc } = await readFile('rocks.epub', breakPart(await book(), 'OPS/a.xhtml'));
    expect(lines(doc).join('\n')).toContain('Marble is explained');
    expect(lines(doc).join('\n')).not.toContain('Igneous Rock is explained');
    expect(doc?.warnings.join(' ')).toMatch(/part of this file is damaged/i);
  });

  it('a whole file has no such note', async () => {
    const { doc } = await readFile('rocks.epub', await book());
    expect(doc?.warnings).toEqual([]);
  });

  it('when nothing is left, the file is called damaged', async () => {
    const e = await error('water.docx', breakPart(fixture('water.docx'), 'word/document.xml'));
    expect(e).toBeInstanceOf(CannotRead);
    expect(e?.message).toMatch(/^This file is damaged: /);
    expect((await error('week.zip', bytes('PK\u0003\u0004 this is no folder at all')))?.message).toBe(DAMAGED);
  });

  it('files in a ZIP folder: the good ones come out, the broken one is marked', async () => {
    const zip = breakPart(await zipOf({ 'a.txt': 'Osmosis is the movement of water. '.repeat(9), 'b.txt': 'Diffusion is the movement of particles. '.repeat(9) }), 'a.txt');
    const { inner } = await readFile('week.zip', zip);
    expect(inner?.map((i) => [i.name, !!i.broken])).toEqual([['a.txt', true], ['b.txt', false]]);
  });

  it('a very full folder says how many files were left out', async () => {
    const r = await readFile('all.zip', await zipOf(Object.fromEntries(Array.from({ length: 320 }, (_, i) => [`notes ${i}.txt`, 'Osmosis is the movement of water.']))));
    expect([r.inner?.length, r.left]).toEqual([300, 20]);
    expect((await readFile('few.zip', await zipOf({ 'a.txt': 'x', 'b.txt': 'y' }))).left).toBeUndefined();
  });

  it('a file whose contents do not fit its name is called damaged, an unknown one is not', async () => {
    const zeros = new Uint8Array(5000);
    expect((await error('slides.pptx', zeros))?.message).toBe('This file is damaged: what is inside is not a .pptx file. Try downloading or saving it again.');
    expect((await error('thing.xyz', zeros))?.message).toMatch(/^Nothing readable was found in this type of file \(\.xyz\)/);
  });

  it('the ZIP reader gives nothing instead of throwing', async () => {
    const z = await openZip(breakPart(await zipOf({ 'x.xml': '<a>some text that is long enough to be packed, packed, packed</a>', 'y.xml': '<b/>' }), 'x.xml'));
    expect(await z.text('x.xml')).toBe('');
    expect(await z.bytes('x.xml')).toBeNull();
    expect(await z.text('y.xml')).toBe('<b/>');
    expect([...z.broken]).toEqual(['x.xml']);
  });
});

describe('old Office files', () => {
  it('the container is read by its own rules', () => {
    const doc = fixture('water.doc');
    expect(isOle(doc)).toBe(true);
    expect(oleNames(doc)).toEqual(expect.arrayContaining(['Root Entry', 'Root Entry/WordDocument']));
    const file = openOle(doc);
    expect(file.stream('worddocument')?.length).toBeGreaterThan(1000);
    expect(file.stream('Root Entry/WordDocument')?.length).toBe(file.stream('WordDocument')?.length);
    expect(file.stream('nothing like this')).toBeNull();
  });

  it('a table of sectors that leads in a circle comes to an end', () => {
    const doc = fixture('water.doc'), v = new DataView(doc.buffer, doc.byteOffset, doc.byteLength);
    // every sector is followed by itself
    const table = v.getInt32(76, true), from = (table + 1) * 512;
    for (let i = 0; i < 128; i++) v.setInt32(from + i * 4, i, true);
    const t = Date.now();
    expect(() => { const f = openOle(doc); f.names.forEach((n) => f.stream(n)); }).not.toThrow(RangeError);
    expect(Date.now() - t).toBeLessThan(1000);
  });

  it('something else with this ending is refused', () => {
    expect(isOle(bytes('just text'))).toBe(false);
    expect(() => openOle(bytes('just text'))).toThrow(CannotRead);
    expect(oleNames(bytes('just text'))).toEqual([]);
  });
});

describe('random damage', () => {
  const sheet = () => new Uint8Array(XLSX.write({ SheetNames: ['A'], Sheets: { A: XLSX.utils.aoa_to_sheet([['Term', 'Meaning'], ...Array.from({ length: 40 }, (_, i) => [`term ${i}`, `the meaning of number ${i}`])]) } }, { type: 'array', bookType: 'xlsx', compression: true }));
  it.each(['water.docx', 'water.doc', 'plates.ppt', 'bio.xls', 'water.rtf', 'terms.xlsx', 'rocks.epub'])('%s ends in a reviewer or a clear sentence', async (name) => {
    const whole = name === 'terms.xlsx' ? sheet() : name === 'rocks.epub' ? await book() : fixture(name);
    const r = rng(name.length * 77);
    for (let round = 0; round < 25; round++) {
      let b = whole.slice();
      const kind = Math.floor(r() * 3);
      if (kind === 0) for (let k = 0; k < 1 + r() * 40; k++) b[Math.floor(r() * b.length)] = Math.floor(r() * 256);
      else if (kind === 1) b = b.slice(0, Math.floor(b.length * (0.1 + r() * 0.9)));
      else { const from = Math.floor(r() * b.length); b.fill(0, from, from + Math.floor(r() * 3000)); }
      const t = Date.now(), e = await error(name, b);
      if (e) { expect(e, `${name} round ${round}: ${e.stack}`).toBeInstanceOf(CannotRead); expect(e.message).toMatch(/^[A-Z“"].*[.]$/s); }
      expect(Date.now() - t, `${name} round ${round}`).toBeLessThan(3000);
    }
  });
});

describe('PDF pages', () => {
  const page = (t: string) => [`Notes about ${t}`, `${t} is one of the things that this small file explains to the student.`, `It takes a second sentence to say what ${t} is good for.`];
  it('a missing page keeps its place, the others are read', async () => {
    const { doc } = await readFile('notes.pdf', pdfOf([page('Osmosis'), page('Diffusion'), null]));
    const text = (n: number) => doc!.units.filter((u) => u.n === n).flatMap((u) => u.blocks.map((b) => ('text' in b ? b.text : ''))).join(' ');
    expect(text(1)).toContain('Osmosis is one of the things');
    expect(text(2)).toContain('Diffusion is one of the things');
    expect(doc?.units.find((u) => u.n === 3)?.pics?.length).toBe(1);
    expect(doc?.warnings.join(' ')).toMatch(/Page 3 is damaged, so its text and anything after it is missing/);
  });
  it('a whole file has no note', async () => {
    const { doc } = await readFile('notes.pdf', pdfOf([page('Osmosis'), page('Diffusion')]));
    expect(doc?.units.map((u) => u.n)).toEqual([1, 2]);
    expect(doc?.warnings).toEqual([]);
  });
  it('a half download and a file that is no PDF get one clear sentence', async () => {
    const whole = pdfOf([page('Osmosis'), page('Diffusion')]);
    for (const b of [whole.slice(0, whole.length - 120), bytes(`%PDF-1.4\n${'x'.repeat(4000)}`)]) {
      const e = await error('broken.pdf', b);
      expect(e).toBeInstanceOf(CannotRead);
      expect(e?.message).toMatch(/damaged/);
    }
  });
});
