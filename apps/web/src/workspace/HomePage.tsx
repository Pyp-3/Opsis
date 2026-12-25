import type { BoardFavorites } from './BoardFavorites';
import { useSharedBoards } from './BoardSharing';
import { appUrl } from '../app-url';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Clock,
  Folder,
  FolderOpen,
  Globe,
  Sparkles,
  Star,
} from 'lucide-react';
import {
  DNS_DEMO,
  EMAIL_DEMO,
  PROCESS_EXAMPLES,
  collectionPathLabel,
  type BoardDocument,
  type BoardGraph,
} from '@opsis/schema';
import type { useBoardLibrary } from './useBoardLibrary';
import { BrandMark } from './BrandMark';
import { HomeBackdrop } from './HomeBackdrop';
import { NodeIcon } from './NodeIcon';
import { boardIcons } from './icons';
import { fetchPublicBoards, updatedLabel, type PublicBoard } from './BoardsPage';
import { navigate } from '../router';
import { useBoardCollections } from './useBoardCollections';
import { boardsInCollectionPath } from './BoardCollections';

const EXAMPLES = [
  { title: 'An email’s journey', graph: EMAIL_DEMO },
  { title: 'DNS lookups', graph: DNS_DEMO },
  ...PROCESS_EXAMPLES.map((graph) => ({ title: graph.title, graph })),
] as const;

const QUESTIONS = [
  'How does a vaccine train the immune system?',
  'What happens when I tap my card to pay?',
  'How does the water cycle work?',
];

/** The front door: ask a question, pick up where you left off, or open an example. */
export function HomePage({
  favorites,
  board,
  busy,
  library,
  onStart,
  onOpen,
  onExample,
}: {
  board: BoardDocument | null;
  busy: boolean;
  favorites: BoardFavorites;
  library: ReturnType<typeof useBoardLibrary>;
  onStart: (question: string) => void;
  onOpen: (id: string) => void;
  onExample: (graph: BoardGraph) => void;
}) {
  const [question, setQuestion] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const [shared, setShared] = useState<PublicBoard[]>([]);
  useEffect(() => {
    document.title = 'Opsis';
    let live = true;
    // Friends' public boards are a bonus here; the page works without them.
    fetchPublicBoards()
      .then((list) => live && setShared(list))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  const { boards: invited } = useSharedBoards(favorites.ids.length > 0);
  // Resolve titles from this account's current listings. A stored ID never grants access.
  const listed = new Map(
    [...shared, ...invited, ...library.entries.filter((entry) => !entry.archived)].map(
      (entry) => [entry.id, entry] as const,
    ),
  );
  const starred = favorites.ids.flatMap((id) => listed.get(id) ?? []);
  const [showAll, setShowAll] = useState(false);
  const { collections } = useBoardCollections(library.refresh);
  const [recentFrom, setRecentFrom] = useState<string | null>(null);
  const others = library.entries.filter(
    (entry) => !entry.archived && entry.id !== library.activeId,
  );
  // Only collections holding at least one of these boards are worth a chip.
  const recentCollections = collections.filter((collection) =>
    others.some((entry) => entry.collectionId === collection.id),
  );
  const from = recentCollections.find((collection) => collection.id === recentFrom);
  const recent = others
    .filter((entry) => !from || entry.collectionId === from.id)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 6);
  const collectionName = (id: string | null | undefined) =>
    id ? collectionPathLabel(collections, id) || undefined : undefined;
  const allBoardsPath = from ? boardsInCollectionPath(from.id) : '/boards';
  const start = (text: string) => {
    if (text.trim() && !busy) onStart(text.trim());
  };
  return (
    <main className="page-main home-page">
      <section className="home-hero">
        <HomeBackdrop />
        <div className="welcome-identity">
          <span className="welcome-mark">
            <BrandMark size={56} />
          </span>
          <span className="welcome-wordmark">
            opsis<span>.</span>
          </span>
        </div>
        <h1>See what you mean.</h1>
        <p>Turn a question into a diagram you can explore, play and share.</p>
        <form
          className="home-ask"
          onSubmit={(event) => {
            event.preventDefault();
            start(question);
          }}
        >
          <label className="sr-only" htmlFor="home-question">
            Start a new canvas with a question
          </label>
          <input
            ref={input}
            id="home-question"
            value={question}
            maxLength={4000}
            disabled={busy}
            placeholder="What would you like to understand?"
            onChange={(event) => setQuestion(event.target.value)}
          />
          <button aria-label="Start a canvas" disabled={busy || !question.trim()}>
            <ArrowUp size={18} />
          </button>
        </form>
        <ul className="home-questions" aria-label="Suggested questions">
          {QUESTIONS.map((text) => (
            <li key={text}>
              <button
                disabled={busy}
                onClick={() => {
                  setQuestion(text);
                  input.current?.focus();
                }}
              >
                {text} <ArrowUpRight size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </section>

      {board && (
        <section className="home-section" aria-labelledby="home-continue">
          <h2 id="home-continue" className="home-section-title">
            <Clock size={14} /> Continue where you left off
          </h2>
          <a
            href={appUrl('/canvas')}
            className="home-continue"
            onClick={(event) => {
              event.preventDefault();
              navigate('/canvas');
            }}
          >
            <span className="home-continue-icons" aria-hidden>
              {board.nodes.slice(0, 4).map((node) => (
                <NodeIcon key={node.id} node={node} size={18} />
              ))}
            </span>
            <span className="home-continue-text">
              <strong>{board.title}</strong>
              <small>
                {board.nodes.length} {board.nodes.length === 1 ? 'concept' : 'concepts'}
                {board.description ? ` · ${board.description}` : ''}
              </small>
            </span>
            <span className="home-go">
              Open canvas <ArrowRight size={14} />
            </span>
          </a>
        </section>
      )}

      {starred.length > 0 && (
        <section className="home-section" aria-labelledby="home-favorites">
          <div className="home-section-head">
            <h2 id="home-favorites" className="home-section-title">
              <Star size={14} fill="currentColor" aria-hidden /> Favorite boards
            </h2>
            {starred.length > 6 && (
              <button
                type="button"
                className="boards-select"
                aria-expanded={showAll}
                onClick={() => setShowAll(!showAll)}
              >
                {showAll ? 'Show fewer' : `Show all ${starred.length}`}
              </button>
            )}
          </div>
          <ul className="home-cards">
            {(showAll ? starred : starred.slice(0, 6)).map((entry) => (
              <li key={entry.id}>
                <button disabled={busy} onClick={() => onOpen(entry.id)}>
                  <strong>{entry.title}</strong>
                  <small>
                    {'ownerName' in entry ? `By ${entry.ownerName} · ` : ''}
                    {updatedLabel(entry.updatedAt)}
                  </small>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {recent.length > 0 && (
        <section className="home-section" aria-labelledby="home-recent">
          <div className="home-section-head">
            <h2 id="home-recent" className="home-section-title">
              <FolderOpen size={14} /> Recent boards
            </h2>
            <a
              href={appUrl(allBoardsPath)}
              onClick={(event) => {
                event.preventDefault();
                navigate(allBoardsPath);
              }}
            >
              {from ? `All in ${from.name}` : 'All boards'} <ArrowRight size={13} />
            </a>
          </div>
          {recentCollections.length > 0 && (
            <div
              className="board-collection-chips home-recent-from"
              role="group"
              aria-label="Recent boards from"
            >
              <button
                type="button"
                aria-pressed={!from}
                disabled={busy}
                onClick={() => setRecentFrom(null)}
              >
                <FolderOpen size={13} /> All collections
              </button>
              {recentCollections.map((collection) => (
                <button
                  key={collection.id}
                  type="button"
                  aria-pressed={from?.id === collection.id}
                  disabled={busy}
                  onClick={() => setRecentFrom(collection.id)}
                >
                  <Folder size={13} /> {collectionPathLabel(collections, collection.id)}
                </button>
              ))}
            </div>
          )}
          <nav aria-label="Saved boards">
            <ul className="home-cards">
              {recent.map((entry) => (
                <li key={entry.id}>
                  <button
                    disabled={busy}
                    aria-label={entry.title}
                    aria-describedby={`updated-${entry.id}`}
                    onClick={() => onOpen(entry.id)}
                  >
                    <strong>{entry.title}</strong>
                    <small id={`updated-${entry.id}`}>
                      {!from && collectionName(entry.collectionId)
                        ? `${collectionName(entry.collectionId)} · `
                        : ''}
                      {updatedLabel(entry.updatedAt)}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        </section>
      )}

      {shared.length > 0 && (
        <section className="home-section" aria-labelledby="home-shared">
          <div className="home-section-head">
            <h2 id="home-shared" className="home-section-title">
              <Globe size={14} /> Shared by others
            </h2>
            <a
              href={appUrl('/boards')}
              onClick={(event) => {
                event.preventDefault();
                navigate('/boards');
              }}
            >
              All boards <ArrowRight size={13} />
            </a>
          </div>
          <nav aria-label="Public boards">
            <ul className="home-cards">
              {shared.slice(0, 6).map((entry) => (
                <li key={entry.id}>
                  <button
                    disabled={busy}
                    aria-label={`${entry.title} by ${entry.ownerName}`}
                    onClick={() => onOpen(entry.id)}
                  >
                    <strong>{entry.title}</strong>
                    <small>
                      By {entry.ownerName} · {updatedLabel(entry.updatedAt)}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        </section>
      )}

      <section className="home-section" aria-labelledby="home-examples">
        <h2 id="home-examples" className="home-section-title">
          <Sparkles size={14} /> Examples · no agent needed
        </h2>
        <nav aria-label="Examples">
          <ul className="home-cards">
            {EXAMPLES.map(({ title, graph }) => {
              const Icon = boardIcons[graph.nodes[1]!.icon];
              return (
                <li key={title}>
                  <button
                    disabled={busy}
                    aria-label={`Open example: ${title}`}
                    onClick={() => onExample(graph)}
                  >
                    <span className="home-card-icon">
                      <Icon size={18} />
                    </span>
                    <strong>{title}</strong>
                    <small>{graph.nodes.length} concepts · playable</small>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      </section>
    </main>
  );
}
