// Public-domain art from the internet: the Art Institute of Chicago's open-access collection. Its
// public-domain images and data are released under CC0, so they can be pinned up freely. Only the
// words you search for are sent; nothing about you or your files leaves the device.
const API = 'https://api.artic.edu/api/v1/artworks/search';
const IIIF = 'https://www.artic.edu/iiif/2';

export interface MuseumArt { id: number; title: string; artist: string; imageId: string; thumb: string; full: string }

/** quick ideas that suit the app: cats, gardens, prints, night scenes */
export const MUSEUM_IDEAS = ['cat', 'woodblock print', 'flowers', 'night', 'tea', 'garden', 'birds', 'ocean wave', 'moon', 'still life'];

export async function searchMuseum(q: string, page = 1, signal?: AbortSignal): Promise<{ items: MuseumArt[]; more: boolean }> {
  const params = new URLSearchParams({
    q, page: String(page), limit: '24',
    fields: 'id,title,artist_title,artist_display,image_id,is_public_domain',
    'query[term][is_public_domain]': 'true',
  });
  // a plain GET (no custom headers) so the browser needs no CORS preflight
  const res = await fetch(`${API}?${params}`, { signal });
  if (!res.ok) throw new Error(`The museum didn’t answer (${res.status}).`);
  const json = await res.json();
  const items: MuseumArt[] = (json.data ?? [])
    .filter((d: any) => d.image_id && d.is_public_domain)
    .map((d: any) => ({
      id: d.id, title: String(d.title ?? 'Untitled'), artist: String(d.artist_title ?? d.artist_display ?? 'Unknown artist').split('\n')[0],
      imageId: d.image_id, thumb: `${IIIF}/${d.image_id}/full/200,/0/default.jpg`, full: `${IIIF}/${d.image_id}/full/600,/0/default.jpg`,
    }));
  const pg = json.pagination ?? {};
  return { items, more: (pg.current_page ?? page) < (pg.total_pages ?? 0) };
}

/** a short credit line kept with the saved picture */
export const museumCredit = (a: MuseumArt) => `${a.title} — ${a.artist} (Art Institute of Chicago, CC0)`;
