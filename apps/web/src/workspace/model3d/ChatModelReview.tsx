import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Mechanism } from './Mechanism';
import { ModelReview, type Review } from './ModelReview';
import { buildSolids } from './solids';
import { explode } from './geometry';
import './model.css';

/** Chat and the Model editor preview the same local solids, calculations and exports. */
export default function ChatModelReview({
  proposal,
  stale,
  finish,
}: {
  proposal: Review;
  stale: boolean;
  finish: (decision: 'apply' | 'discard' | 'done') => void;
}) {
  const [selected, select] = useState<string | null>(null);
  const solids = useMemo(() => buildSolids(proposal.scene.parts), [proposal.scene]);
  const preview = useMemo(
    () => explode(solids, (proposal.actions?.explode ?? 0) / 100),
    [solids, proposal.actions],
  );
  return createPortal(
    <section
      className="generation-review model-workspace chat-model-review"
      aria-label="Review 3D proposal"
    >
      <div className="model-main">
        <Mechanism
          scene={proposal.scene}
          initialTime={proposal.actions?.simulateAt}
          solids={preview}
          selected={selected}
          select={select}
        />
      </div>
      <div className="model-inspector">
        <h2>Review 3D model</h2>
        <ModelReview
          proposal={proposal}
          solids={solids}
          stale={stale}
          accept={(changed) => finish(changed ? 'apply' : 'done')}
          discard={() => finish('discard')}
        />
      </div>
    </section>,
    document.body,
  );
}
