import { useState } from 'react';
import { Star } from 'lucide-react';
import { MAX_FAVORITE_BOARDS } from '@opsis/schema';
import { accountSetting, setBoardFavorite } from './account-settings';

/** Keep a single pending write across library tabs and Home. A star is private to the account. */
export function useBoardFavorites() {
  const [ids, setIds] = useState(() => accountSetting('favorite-boards') ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  async function toggle(id: string) {
    if (saving) return;
    const add = !ids.includes(id);
    setSaving(true);
    setError('');
    try {
      const next = await setBoardFavorite(id, add);
      setIds(next);
      if (add && !next.includes(id))
        setError(`Remove a favorite first. You can keep up to ${MAX_FAVORITE_BOARDS} boards.`);
    } catch {
      setError('Could not save your favorites. Try again.');
    } finally {
      setSaving(false);
    }
  }
  return { ids, saving, error, toggle };
}

export type BoardFavorites = ReturnType<typeof useBoardFavorites>;

export function FavoriteButton({
  board,
  favorites,
}: {
  board: { id: string; title: string };
  favorites: BoardFavorites;
}) {
  const starred = favorites.ids.includes(board.id);
  return (
    <button
      type="button"
      className="board-favorite"
      aria-pressed={starred}
      aria-label={`Favorite ${board.title}`}
      title={starred ? 'Remove from favorites' : 'Add to favorites'}
      disabled={favorites.saving}
      onClick={() => void favorites.toggle(board.id)}
    >
      <Star size={17} fill={starred ? 'currentColor' : 'none'} aria-hidden />
    </button>
  );
}
