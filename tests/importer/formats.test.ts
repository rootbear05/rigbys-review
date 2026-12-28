// Every kind of file goes through the same door (readFile) and must come out as a usable outline.
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { readFile } from '@/features/importer/read';
import { CannotRead } from '@/features/importer/types';
import { browserParts, bytes, lines, mobiOf, tarOf, zipOf } from './helpers';

beforeAll(browserParts);
const fixture = (n: string) => new Uint8Array(fs.readFileSync(path.join(__dirname, 'fixtures', n)));
const read = (name: string, data: Uint8Array | string) => readFile(name, typeof data === 'string' ? bytes(data) : data);
const outline = async (name: string, data: Uint8Array | string) => lines((await read(name, data)).doc);

const WATER = ['#1 The Water Cycle', '#2 How Water Moves', '#3 Stages of the Cycle', '- Evaporation', '| Aquifer | An underground layer of rock that holds water'];

describe('Office files', () => {
  it.each(['water.docx', 'water.doc', 'water.rtf'])('%s keeps headings, lists and tables', async (n) => {
    const out = await outline(n, fixture(n));
    for (const l of WATER) expect(out).toContain(l);
    expect(out.join('\n')).toContain('1 m³ of H₂O');
    expect(out.join('\n')).toMatch(/Which process turns liquid water into vapor\?/);
  });

  it('plates.ppt (PowerPoint 97) keeps slide titles, notes and tables', async () => {
    const { doc } = await read('plates.ppt', fixture('plates.ppt'));
    const out = lines(doc);
    expect(doc?.deck).toBe(true);
    expect(doc?.unitName).toBe('slide');
    expect(out).toContain('#2 The Layers of the Earth');
    expect(out).toContain('- Crust: the thin outer layer of solid rock');
    expect(out).toContain('The mantle makes up about 84 percent of the volume of the Earth.');
    expect(out).toContain('| Transform | Plates slide past each other | San Andreas Fault');
  });

  it('bio.xls gives cards from a term list and questions from a quiz sheet', async () => {
    const { doc } = await read('bio.xls', fixture('bio.xls'));
    expect(doc?.cards).toHaveLength(4);
    expect(doc?.cards?.[0]).toMatchObject({ front: 'Photosynthesis', back: 'The process plants use to make food from sunlight' });
    expect(doc?.questions?.[0]).toMatchObject({ type: 'multiple_choice', answer: 1, choices: ['Oxygen', 'Carbon dioxide', 'Nitrogen', 'Helium'] });
    expect(lines(doc)).toContain('| Jupiter | 95 | Gas giant');
  });

  it('reads equations inside Word files', async () => {
    const w = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"';
    const r = (t: string) => `<m:r><m:t>${t}</m:t></m:r>`;
    const file = await zipOf({
      '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
      'word/document.xml': `<w:document ${w}><w:body><w:p><w:r><w:t>Quadratic formula</w:t></w:r></w:p><w:p><m:oMath>${r('x=')}<m:f><m:num>${r('−b±')}<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e><m:sSup><m:e>${r('b')}</m:e><m:sup>${r('2')}</m:sup></m:sSup>${r('−4ac')}</m:e></m:rad></m:num><m:den>${r('2a')}</m:den></m:f></m:oMath></w:p></w:body></w:document>`,
    });
    expect((await outline('formula.docx', file)).join('\n')).toContain('x=(−b±√(b²−4ac))/2a');
  });
});

describe('text and web files', () => {
  it('plain text: titles, lists and other encodings', async () => {
    const t = 'CELL BIOLOGY\n\nA cell is the basic unit of life.\n\nParts of the Cell\n- Nucleus: controls the cell\n- Mitochondria: makes energy\n\n1. Cells come from other cells.\n2. All living things are made of cells.\n';
    const out = await outline('notes.txt', t);
    expect(out[0]).toMatch(/^#\d CELL BIOLOGY$/);
    expect(out).toContain('- Nucleus: controls the cell');
    expect(out).toContain('- 2. All living things are made of cells.');
    const wide = new Uint8Array([0xff, 0xfe, ...Array.from('Señor Peña wrote the first page of notes.').flatMap((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])]);
    expect((await outline('wide.txt', wide))[0]).toContain('Señor Peña');
    const old = new Uint8Array([...bytes('Jos'), 0xe9, ...bytes(' Rizal was born in Calamba in 1861.')]);
    expect((await outline('old.txt', old))[0]).toBe('José Rizal was born in Calamba in 1861.');
  });

  it('Markdown, with formulas and tables', async () => {
    const out = await outline('n.md', '# Physics\n\n## Motion\n\n**Velocity** is speed with a direction.\n\n$$v = \\frac{d}{t}$$\n\n| Symbol | Meaning |\n|---|---|\n| $v$ | velocity |\n\n- one\n  - two\n\n```js\nlet a = 1;\n```\n');
    expect(out).toContain('#1 Physics');
    expect(out).toContain('Velocity is speed with a direction.');
    expect(out).toContain('v = d/t');
    expect(out).toContain('| v | velocity');
    expect(out).toContain('  - two');
    expect(out).toContain('let a = 1;');
  });

  it('web pages without menus and scripts', async () => {
    const { doc } = await read('page.html', '<!doctype html><html><head><title>Volcanoes</title><script>var x="secret"</script></head><body><nav><a href="#">Home</a><a href="#">Shop</a></nav><article><h1>Volcanoes</h1><p>A <b>volcano</b> is an opening in the crust of the Earth.</p><dl><dt>Magma</dt><dd>Melted rock below the ground</dd></dl></article><footer>Copyright</footer></body></html>');
    const out = lines(doc).join('\n');
    expect(doc?.title).toBe('Volcanoes');
    expect(out).toContain('A volcano is an opening in the crust of the Earth.');
    expect(out).toMatch(/Magma.*Melted rock below the ground/);
    expect(out).not.toMatch(/secret|Shop|Copyright/);
  });

  it('LaTeX', async () => {
    const out = await outline('a.tex', '\\documentclass{article}\\title{Limits}\\begin{document}\\maketitle\\section{Idea}A \\textbf{limit} is the value a function gets close to.\\begin{itemize}\\item First\\item Second\\end{itemize}\\[\\lim_{x\\to 0}\\frac{\\sin x}{x}=1\\]\\end{document}');
    expect(out.some((l) => /^#\d Idea$/.test(l))).toBe(true);
    expect(out).toContain('A limit is the value a function gets close to.');
    expect(out).toContain('- Second');
    expect(out.join('\n')).toContain('lim(x→0) (sin x)/x = 1');
  });

  it('subtitles become normal sentences', async () => {
    const out = await outline('lecture.srt', '1\n00:00:01,000 --> 00:00:03,000\nToday we talk about\n\n2\n00:00:03,000 --> 00:00:06,000\nthe water cycle. It never stops.\n\n3\n00:00:06,000 --> 00:00:09,000\n<i>Rain</i> falls from clouds.\n');
    expect(out.join(' ')).toContain('Today we talk about the water cycle. It never stops. Rain falls from clouds.');
  });

  it('source code keeps the names and comments', async () => {
    const { doc, type } = await read('area.py', '"""Shapes and their areas."""\n\ndef circle_area(r):\n    """Returns the area of a circle."""\n    return 3.14159 * r ** 2\n');
    expect(type.kind).toBe('code');
    expect(lines(doc).join('\n')).toContain('circle_area');
  });
});

describe('tables and question banks', () => {
  it('CSV with semicolons, tabs and quotes', async () => {
    const a = (await read('t.csv', 'Term;Definition\nAtom;"The smallest part of an element; it has a nucleus"\nIon;A charged atom\nIsotope;Same element, other mass\n')).doc;
    expect(a?.cards?.[0]).toMatchObject({ front: 'Atom', back: 'The smallest part of an element; it has a nucleus' });
    const b = (await read('quizlet.txt', 'Mitosis\tDivision of a body cell\nMeiosis\tDivision that makes sex cells\nZygote\tA fertilized egg cell\n')).doc;
    expect(b?.cards).toHaveLength(3);
  });

  it('JSON question banks in common shapes', async () => {
    const q = [
      { question: 'What is 2 + 2?', options: ['3', '4', '5'], answer: '4', explanation: 'Count on your fingers.' },
      { question: 'The Earth is round.', type: 'true_false', answer: true },
      { question: 'Capital of the Philippines?', answer: 'Manila' },
    ];
    const { doc } = await read('bank.json', JSON.stringify({ questions: q }));
    expect(doc?.questions).toHaveLength(3);
    expect(doc?.questions?.[0]).toMatchObject({ type: 'multiple_choice', answer: 1 });
    expect(doc?.questions?.[1]).toMatchObject({ type: 'true_false', answer: true });
    expect(doc?.questions?.[2]).toMatchObject({ type: 'identification', answer: 'Manila' });
  });

  it('Moodle question banks', async () => {
    const xml = '<?xml version="1.0"?><quiz><question type="multichoice"><name><text>q</text></name><questiontext format="html"><text><![CDATA[<p>Largest planet?</p>]]></text></questiontext><answer fraction="0"><text>Mars</text></answer><answer fraction="100"><text>Jupiter</text></answer></question><question type="truefalse"><questiontext><text>The Sun is a star.</text></questiontext><answer fraction="100"><text>true</text></answer><answer fraction="0"><text>false</text></answer></question></quiz>';
    const { doc } = await read('moodle.xml', xml);
    expect(doc?.questions?.[0]).toMatchObject({ prompt: 'Largest planet?', choices: ['Mars', 'Jupiter'], answer: 1 });
    expect(doc?.questions?.[1]).toMatchObject({ type: 'true_false', answer: true });
  });

  it('Jupyter notebooks', async () => {
    const nb = { nbformat: 4, metadata: { language_info: { name: 'python' } }, cells: [{ cell_type: 'markdown', source: ['# Statistics\n', 'The **mean** is the average of the values.'] }, { cell_type: 'code', source: 'sum(x)/len(x)', outputs: [] }] };
    const out = await outline('a.ipynb', JSON.stringify(nb));
    expect(out[0]).toBe('#1 Statistics');
    expect(out).toContain('sum(x)/len(x)');
  });

  it('Anki decks with basic and cloze notes', async () => {
    const initSqlJs = (await import('sql.js')).default;
    const SQL = await initSqlJs();
    const db = new SQL.Database();
    db.run('CREATE TABLE col(decks TEXT, models TEXT); CREATE TABLE notes(id INTEGER, mid INTEGER, flds TEXT); CREATE TABLE cards(id INTEGER, nid INTEGER, did INTEGER);');
    db.run('INSERT INTO col VALUES(?,?)', [JSON.stringify({ 5: { name: 'Biology::Cells' } }), JSON.stringify({ 7: { flds: [{ name: 'Front' }, { name: 'Back' }] } })]);
    db.run('INSERT INTO notes VALUES(1,7,?),(2,7,?)', ['Powerhouse of the cell?\u001f<b>Mitochondria</b>[sound:x.mp3]', '{{c1::Osmosis}} is the movement of {{c2::water}}\u001f']);
    db.run('INSERT INTO cards VALUES(1,1,5),(2,2,5)');
    const deck = await zipOf({ 'collection.anki2': db.export(), media: '{}' });
    const { doc, type } = await read('cells.apkg', deck);
    expect(type.kind).toBe('anki');
    expect(doc?.cards).toContainEqual(expect.objectContaining({ front: 'Powerhouse of the cell?', back: 'Mitochondria', tag: 'Cells' }));
    expect(doc?.cards).toContainEqual(expect.objectContaining({ front: '___ is the movement of water', blanks: ['Osmosis'] }));
  });
});

describe('books and email', () => {
  const chapter = (t: string) => `<h1>${t}</h1><p>${t} is explained in this chapter with enough words to count as a real part of the book for a student who reads it.</p>`;

  it('EPUB in reading order', async () => {
    const file = await zipOf({
      mimetype: 'application/epub+zip',
      'META-INF/container.xml': '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>',
      'OPS/book.opf': '<package xmlns="http://www.idpf.org/2007/opf"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Rocks</dc:title></metadata><manifest><item id="b" href="b.xhtml" media-type="application/xhtml+xml"/><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>',
      'OPS/a.xhtml': `<html xmlns="http://www.w3.org/1999/xhtml"><body>${chapter('Igneous Rock')}</body></html>`,
      'OPS/b.xhtml': `<html xmlns="http://www.w3.org/1999/xhtml"><body>${chapter('Marble')}</body></html>`,
    });
    const { doc } = await read('rocks.epub', file);
    expect(doc?.title).toBe('Rocks');
    expect(doc?.units.map((u) => u.label)).toEqual(['Igneous Rock', 'Marble']);
  });

  it('FB2 and Kindle files', async () => {
    const fb2 = '<?xml version="1.0"?><FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0"><description><title-info><book-title>Stars</book-title></title-info></description><body><section><title><p>Red Giants</p></title><p>A red giant is a very large star that is near the end of its life and shines with a red color in the night sky.</p></section></body></FictionBook>';
    expect(lines((await read('stars.fb2', fb2)).doc).join('\n')).toContain('A red giant is a very large star');
    const { doc } = await read('book.mobi', mobiOf('Rivers', `<html><body>${chapter('Rivers')}<mbp:pagebreak/>${chapter('Lakes')}</body></html>`));
    expect(doc?.title).toBe('Rivers');
    expect(doc?.units).toHaveLength(2);
  });

  it('emails with attachments', async () => {
    const eml = ['From: teacher@example.com', 'Subject: =?utf-8?B?TGVzc29uIDM=?=', 'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="X"', '', '--X', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: quoted-printable', '', 'Please study the attached notes about friction before our class on Monday=2E', '--X', 'Content-Type: text/plain; name="friction.txt"', 'Content-Disposition: attachment; filename="friction.txt"', 'Content-Transfer-Encoding: base64', '', Buffer.from('Friction is a force that slows things down.').toString('base64'), '--X--', ''].join('\r\n');
    const r = await read('mail.eml', eml);
    expect(r.doc?.title).toBe('Lesson 3');
    expect(lines(r.doc).join('\n')).toContain('before our class on Monday.');
    expect(r.inner?.map((i) => i.name)).toEqual(['friction.txt']);
  });
});

describe('folders and wrong names', () => {
  it('ZIP and tar.gz give the files inside', async () => {
    const z = await read('week1.zip', await zipOf({ 'Week 1/a.txt': 'hello there', 'Week 1/b.md': '# B', '__MACOSX/x': 'junk', '.DS_Store': 'junk' }));
    expect(z.inner?.map((i) => i.name).sort()).toEqual(['Week 1/a.txt', 'Week 1/b.md']);
    const t = await read('notes.tar.gz', new Uint8Array(gzipSync(tarOf({ 'notes/one.txt': 'first file', 'notes/two.txt': 'second file' }))));
    const names = (t.inner ?? []).map((i) => i.name);
    expect(names.length).toBe(2);
    expect(names.join()).toContain('one.txt');
  });

  it('goes by the contents, not by the name', async () => {
    expect((await read('report.pdf', fixture('water.docx'))).type.kind).toBe('docx');
    expect((await read('noextension', fixture('water.doc'))).type.kind).toBe('doc');
    expect((await read('page.txt', '{\\rtf1 {\\b Heat} moves from hot to cold things.\\par}')).type.kind).toBe('rtf');
  });

  it('explains clearly why a file cannot be read', async () => {
    const why = async (name: string, data: Uint8Array | string) => { try { await read(name, data); return 'no error'; } catch (e) { expect(e).toBeInstanceOf(CannotRead); return (e as Error).message; } };
    expect(await why('a.pdf', new Uint8Array())).toMatch(/empty/i);
    expect(await why('talk.mp3', new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0]))).toMatch(/transcript/i);
    expect(await why('setup.exe', new Uint8Array([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0, 0, 0]))).toMatch(/program/i);
    expect(await why('x.bin', new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 0, 0]))).toMatch(/save it as PDF/i);
    expect(await why('notes.gdoc', '{"url":"https://docs.google.com/document/d/abc"}')).toMatch(/shortcut/i);
  });
});
