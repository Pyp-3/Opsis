import { lazy, Suspense } from 'react';
import type { BoardDocument } from '@opsis/schema';
import { Box, BookOpen, Workflow } from 'lucide-react';

const ReadModel = lazy(() =>
  import('./model3d/ModelWorkspace').then((module) => ({ default: module.ModelWorkspace })),
);
export function SharedModel({ board }: { board: BoardDocument }) {
  return (
    <Suspense fallback={<p role="status">Opening model…</p>}>
      <ReadModel board={board} editable={false} />
    </Suspense>
  );
}
export type ReaderView = 'canvas' | 'info' | 'model';
export function ReaderViewTabs({
  view,
  onView,
  hasModel,
}: {
  view: ReaderView;
  hasModel: boolean;
  onView: (view: ReaderView) => void;
}) {
  const views = [
    { id: 'canvas' as const, name: 'Canvas', Icon: Workflow },
    { id: 'info' as const, name: 'Info', Icon: BookOpen },
    ...(hasModel ? [{ id: 'model' as const, name: 'Model', Icon: Box }] : []),
  ];
  const active = view === 'model' && !hasModel ? 'canvas' : view;
  return (
    <div className="workspace-tabs reader-view-tabs" role="tablist" aria-label="Board views">
      {views.map(({ id, name, Icon }, index) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={active === id}
          tabIndex={active === id ? 0 : -1}
          onClick={() => onView(id)}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            const next =
              (index + (event.key === 'ArrowRight' ? 1 : -1) + views.length) % views.length;
            onView(views[next]!.id);
            const tabs =
              event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role=tab]');
            tabs?.[next]?.focus();
          }}
        >
          <Icon size={15} aria-hidden />
          <span className="tab-label">{name}</span>
        </button>
      ))}
    </div>
  );
}
