import { create } from 'zustand';

interface ViewerState { at: { documentId: number; page: number | null; words: string[] } | null }
export const useViewer = create<ViewerState>(() => ({ at: null }));

/** Shows a page of a file on top of whatever is open. `words` are marked in the text. */
export const openPage = (documentId: number, page?: number | null, words: string[] = []) => useViewer.setState({ at: { documentId, page: page ?? null, words } });
export const closePage = () => useViewer.setState({ at: null });
