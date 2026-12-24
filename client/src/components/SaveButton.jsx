import { useMutation } from '@tanstack/react-query';
import { del, put } from '../lib/api.js';
import { cache, patchListing } from '../lib/cache.js';
import { useGate } from '../lib/gate.js';
import { say } from '../lib/toast.js';
import { Icon } from './Icon.jsx';
import './SaveButton.css';

export function useSave({ id, saved }) {
  const gate = useGate();
  const { mutate } = useMutation({
    // One after the other, so two quick taps can't overtake each other.
    scope: { id: `save ${id}` },
    mutationFn: (next) => (next ? put : del)(`/listings/${id}/save`),
    onMutate: (next) => patchListing(id, { saved: next }),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['items', 'saved'] }),
    onError: (error, next) => {
      patchListing(id, { saved: !next });
      say(error.message);
    },
  });
  return () => gate(() => mutate(!saved), id);
}

export function SaveButton({ item, label = false }) {
  const toggle = useSave(item);
  const { saved, title } = item;
  return (
    <button
      type="button"
      className={label ? 'save plain' : 'save square'}
      aria-pressed={saved}
      aria-label={label ? undefined : `Save ${title}`}
      onClick={toggle}
    >
      <Icon name="heart" filled={saved} />
      {label && (saved ? 'Saved' : 'Save')}
    </button>
  );
}
