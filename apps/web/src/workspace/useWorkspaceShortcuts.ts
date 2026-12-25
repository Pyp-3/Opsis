import { useEffect } from 'react';
import { navigate } from '../router';
import { removeNode } from './model';
import type { useBoardPages } from './useBoardPages';

// Info edits board history too. Only a visible canvas can delete a diagram selection.
export function useWorkspaceShortcuts({
  canDelete,
  editing,
  pages,
  selected,
  selectedEdge,
  clearSelection,
  undo,
}: {
  canDelete: boolean;
  editing: boolean;
  pages: ReturnType<typeof useBoardPages>;
  selected: string | null;
  selectedEdge: string | null;
  clearSelection: () => void;
  undo: (redo?: boolean) => void;
}) {
  const { boardRef, commit } = pages;
  // Delete the selected concept or connection with the Delete/Backspace key. Routed through
  // commit() so it is one undoable action and the board document stays in sync (ReactFlow's
  // own deletion is disabled via deleteKeyCode). Ignored while typing in a field.
  useEffect(() => {
    if (!canDelete) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.isContentEditable ||
          /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) ||
          target.closest('[contenteditable="true"]'))
      )
        return;
      const current = boardRef.current;
      if (!current) return;
      if (selected) {
        event.preventDefault();
        commit(removeNode(current, selected));
        clearSelection();
      } else if (selectedEdge) {
        event.preventDefault();
        commit({ ...current, edges: current.edges.filter((edge) => edge.id !== selectedEdge) });
        clearSelection();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canDelete, selected, selectedEdge, boardRef, commit, clearSelection]);
  useEffect(() => {
    if (!editing) return;
    const handler = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLElement &&
        event.target.closest('input,textarea,select,[contenteditable]')
      )
        return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        undo(event.shiftKey);
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        undo(true);
      }
      if (event.key === 'Escape') {
        clearSelection();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [undo, editing, clearSelection]);

  // Ctrl/⌘ K opens search from anywhere in the workspace.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey) || event.altKey)
        return;
      event.preventDefault();
      navigate('/search');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
