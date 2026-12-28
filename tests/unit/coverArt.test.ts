import { describe, it, expect } from 'vitest';
import { extractCover } from '@/features/spotify/coverArt';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5]);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 9, 9, 0xff, 0xd9]);
const enc = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const syncsafe = (n: number) => [(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127];
const fakeAudio = [0xff, 0xfb, 0x90, 0x00, 0, 0, 0, 0];

function id3(ver: 3 | 4, img: Uint8Array) {
  const body = [0, ...enc('image/png'), 0, 3, ...enc('cover'), 0, ...img];
  const frame = [...enc('TIT2'), ...(ver === 4 ? syncsafe(6) : be32(6)), 0, 0, 0, ...enc('Title'),
    ...enc('APIC'), ...(ver === 4 ? syncsafe(body.length) : be32(body.length)), 0, 0, ...body];
  return new Uint8Array([...enc('ID3'), ver, 0, 0, ...syncsafe(frame.length + 10), ...frame, ...new Array(10).fill(0), ...fakeAudio]);
}

describe('embedded album cover', () => {
  it('reads ID3v2.3 and v2.4 APIC frames (MP3)', () => {
    for (const v of [3, 4] as const) {
      const c = extractCover(id3(v, PNG));
      expect(c?.mime).toBe('image/png');
      expect(Array.from(c!.data)).toEqual(Array.from(PNG));
    }
  });
  it('reads a FLAC picture block', () => {
    const mime = enc('image/jpeg');
    const pic = [...be32(3), ...be32(mime.length), ...mime, ...be32(0), ...be32(1), ...be32(1), ...be32(24), ...be32(0), ...be32(JPG.length), ...JPG];
    const streaminfo = new Array(34).fill(0);
    const bytes = new Uint8Array([...enc('fLaC'), 0, 0, 0, 34, ...streaminfo, 0x86, 0, (pic.length >> 8) & 255, pic.length & 255, ...pic]);
    const c = extractCover(bytes);
    expect(c?.mime).toBe('image/jpeg');
    expect(Array.from(c!.data)).toEqual(Array.from(JPG));
  });
  it('reads an MP4/M4A covr atom', () => {
    const atom = (type: string, inner: number[]) => [...be32(inner.length + 8), ...enc(type), ...inner];
    const data = atom('data', [0, 0, 0, 13, 0, 0, 0, 0, ...JPG]);
    const meta = atom('meta', [0, 0, 0, 0, ...atom('ilst', atom('covr', data))]);
    const bytes = new Uint8Array([...atom('ftyp', enc('M4A 0000')), ...atom('moov', atom('udta', meta))]);
    const c = extractCover(bytes);
    expect(c?.mime).toBe('image/jpeg');
    expect(Array.from(c!.data)).toEqual(Array.from(JPG));
  });
  it('returns nothing for files without a cover or for junk', () => {
    expect(extractCover(new Uint8Array(fakeAudio))).toBeNull();
    expect(extractCover(new Uint8Array([...enc('ID3'), 3, 0, 0, 127, 127, 127, 127]))).toBeNull();
    expect(extractCover(new Uint8Array(0))).toBeNull();
  });
});
