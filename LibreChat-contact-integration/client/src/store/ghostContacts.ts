// client/src/store/ghostContacts.ts
import { atom, useRecoilState, useRecoilValue, useSetRecoilState } from 'recoil';

export interface GhostSuggestion {
  id: string;
  name: string;
  company?: string;
  role?: string;
  email?: string;
  notes?: string;
}

let counter = 0;

const ghostContactSuggestionsAtom = atom<GhostSuggestion[]>({
  key: 'ghostContactSuggestions',
  default: [],
});

export { ghostContactSuggestionsAtom };

/** Hook that returns the full suggestion list. */
export const useGhostSuggestions = () => useRecoilValue(ghostContactSuggestionsAtom);

/** Hook that returns the setter for the suggestion list. */
export const useSetGhostSuggestions = () => useSetRecoilState(ghostContactSuggestionsAtom);

/** Hook that returns both the list and standard Recoil setter. */
export const useGhostSuggestionsState = () => useRecoilState(ghostContactSuggestionsAtom);

/** Stable helper — add deduplicated suggestions (call inside a component using useSetGhostSuggestions). */
export const buildAddSuggestions =
  (set: ReturnType<typeof useSetRecoilState<GhostSuggestion[]>>) =>
  (items: Omit<GhostSuggestion, 'id'>[]) =>
    set((prev) => {
      const existingNames = new Set(prev.map((s) => s.name.toLowerCase()));
      const fresh = items.filter((item) => !existingNames.has(item.name.toLowerCase()));
      if (fresh.length === 0) return prev;
      return [...prev, ...fresh.map((item) => ({ ...item, id: `ghost-${++counter}` }))];
    });

/** Stable helper — dismiss one suggestion by id. */
export const buildDismissSuggestion =
  (set: ReturnType<typeof useSetRecoilState<GhostSuggestion[]>>) =>
  (id: string) =>
    set((prev) => prev.filter((s) => s.id !== id));
