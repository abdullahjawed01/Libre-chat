// client/src/components/SidePanel/Contacts/GhostContactToast.tsx
import { useState } from 'react';
import { UserPlus, X, Sparkles } from 'lucide-react';
import { useRecoilState } from 'recoil';
import { ghostContactSuggestionsAtom } from '~/store/ghostContacts';
import { useCreateContactMutation } from '~/data-provider/Contacts/queries';

import type { GhostSuggestion } from '~/store/ghostContacts';

export default function GhostContactToast() {
  const [suggestions, setSuggestions] = useRecoilState(ghostContactSuggestionsAtom);
  const createMutation = useCreateContactMutation();
  const [savingId, setSavingId] = useState<string | null>(null);

  const dismiss = (id: string) => setSuggestions((prev) => prev.filter((s) => s.id !== id));

  const handleAdd = async (suggestion: GhostSuggestion) => {
    setSavingId(suggestion.id);
    try {
      await createMutation.mutateAsync({
        name: suggestion.name,
        company: suggestion.company ?? '',
        role: suggestion.role ?? '',
        email: suggestion.email ?? '',
        notes: suggestion.notes ?? '',
      });
      dismiss(suggestion.id);
    } catch {
      // Let the user try again manually
    } finally {
      setSavingId(null);
    }
  };

  if (suggestions.length === 0) return null;

  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-border-medium bg-surface-primary p-2 shadow-lg">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-medium text-text-secondary">
          <Sparkles className="size-3.5 text-yellow-500" />
          <span>Suggested Contacts</span>
        </div>
        <button
          onClick={() => setSuggestions([])}
          className="rounded p-0.5 text-text-tertiary hover:text-text-secondary"
          aria-label="Dismiss all suggestions"
        >
          <X className="size-3" />
        </button>
      </div>

      {suggestions.slice(0, 3).map((suggestion) => (
        <div
          key={suggestion.id}
          className="flex items-center justify-between gap-2 rounded-md border border-border-light bg-surface-secondary px-2.5 py-2 transition-all hover:border-border-medium"
        >
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium text-text-primary">{suggestion.name}</div>
            {(suggestion.role || suggestion.company) && (
              <div className="truncate text-xs text-text-secondary">
                {[suggestion.role, suggestion.company].filter(Boolean).join(' · ')}
              </div>
            )}
            {suggestion.email && (
              <div className="truncate text-xs text-text-tertiary">{suggestion.email}</div>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              onClick={() => handleAdd(suggestion)}
              disabled={savingId === suggestion.id}
              className="rounded-md bg-green-600 p-1 text-white transition-colors hover:bg-green-700 disabled:opacity-50"
              title="Add to contacts"
              aria-label={`Add ${suggestion.name} to contacts`}
            >
              <UserPlus className="size-3.5" />
            </button>
            <button
              onClick={() => dismiss(suggestion.id)}
              className="rounded-md p-1 text-text-tertiary transition-colors hover:bg-surface-hover hover:text-text-secondary"
              title="Dismiss"
              aria-label={`Dismiss suggestion for ${suggestion.name}`}
            >
              <X className="size-3.5" />
            </button>
          </div>
        </div>
      ))}

      {suggestions.length > 3 && (
        <div className="text-center text-xs text-text-tertiary">
          +{suggestions.length - 3} more suggestion{suggestions.length - 3 !== 1 ? 's' : ''}
        </div>
      )}
    </div>
  );
}
