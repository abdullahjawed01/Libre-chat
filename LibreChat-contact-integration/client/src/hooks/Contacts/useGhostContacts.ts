import axios from 'axios';
import { useCallback, useRef } from 'react';
import { useSetRecoilState } from 'recoil';
import { ghostContactSuggestionsAtom } from '~/store/ghostContacts';

let counter = 0;

/**
 * Orchestration hook for ghost contact extraction.
 * Uses axios (carries auth cookies automatically).
 * Each unique message element triggers its own 1.5s debounced call.
 */
export function useGhostContacts() {
  const setSuggestions = useSetRecoilState(ghostContactSuggestionsAtom);

  const extractFromText = useCallback(
    async (text: string) => {
      if (!text || text.length < 20) return;

      try {
        const { data } = await axios.post<{
          suggestions: Array<{ name: string; company?: string; role?: string; email?: string; notes?: string }>;
        }>('/api/contacts/extract', { text });

        if (data.suggestions?.length > 0) {
          setSuggestions((prev) => {
            const existingNames = new Set(prev.map((s) => s.name.toLowerCase()));
            const fresh = data.suggestions.filter(
              (item) => !existingNames.has(item.name.toLowerCase()),
            );
            if (fresh.length === 0) return prev;
            return [...prev, ...fresh.map((item) => ({ ...item, id: `ghost-${++counter}` }))];
          });
        }
      } catch {
        // Silently ignore — ghost contacts are best-effort
      }
    },
    [setSuggestions],
  );

  return { extractFromText };
}
