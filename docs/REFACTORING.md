# Refactoring Opsis

This record accompanies the October 2026 maintainability refactor. The agreed goal
is code that a human can follow and an agent can extend without repeating domain
rules. Current UI behavior and active data contracts remain stable. Legacy product
retirement and confirmed bug fixes are deliberate exceptions, recorded below.

## Source review and working principles

The research covered all current public catalogue entries on Refactoring.Guru:
23 code smells, 66 techniques, and the intent/applicability of all 22 patterns
currently listed. Introductory principles and the explanatory smell/technique prose
were reviewed. Language-specific sample variants and paid materials were excluded.
The pattern catalogue differs from the original GoF book's 23-pattern list; it does
not include Interpreter. Sources: [refactoring catalogue](https://refactoring.guru/refactoring/catalog),
[pattern catalogue](https://refactoring.guru/design-patterns/catalog),
[pattern history](https://refactoring.guru/design-patterns/history).

Use small verified changes and distinguish behavior changes from structural work.
Tests should protect observable contracts rather than private implementation shape.
See [the refactoring process](https://refactoring.guru/refactoring/how-to).

Clarity depends on responsibility placement and unnecessary complexity, not merely
file length. Extraction has inverse techniques: inline a component or remove a
delegate when indirection is the problem. Patterns are options to evaluate, not a
checklist to impose. See [clean code](https://refactoring.guru/refactoring/what-is-refactoring),
[techniques](https://refactoring.guru/refactoring/techniques), and
[criticism of patterns](https://refactoring.guru/design-patterns/criticism).

### Applying the smell and technique families

| Family                                      | Opsis decision                                                                                                                                                   |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bloaters / composing methods                | Extract named UI, persistence, generation and calculation responsibilities; keep declarative icon data together.                                                 |
| Change preventers / moving responsibilities | Give board edit/history rules one owner instead of repeating them across browser, API and MCP.                                                                   |
| Dispensables / inline and remove            | Delete the approved retired application and pipeline, and avoid tiny forwarding modules or hypothetical extension points.                                        |
| Couplers / interfaces and delegation        | Keep schema independent, provider execution behind the harness, and calculation behind the engine contract.                                                      |
| Data organization                           | Preserve validated records, typed unions and serialized formats; name history limits and explicit invalidation policies.                                         |
| Conditional and call simplification         | Preserve guard order, side effects, cancellation and injected dependencies while making the normal path easier to follow.                                        |
| Object-oriented misuse / generalization     | Use idiomatic TypeScript functions and Rust enums; introduce no inheritance framework. Exhaustive Rust matches and plain validated records are appropriate here. |

These decisions apply the [smell catalogue](https://refactoring.guru/refactoring/smells)
and [technique families](https://refactoring.guru/refactoring/techniques). Their
tradeoffs matter: similar-looking code can encode different policies, and grouping
parameters must not create unwanted dependencies. Rust `Result` and stable wire
errors remain intact rather than mechanically introducing exceptions.

### Pattern applicability

- Creational patterns: existing client factories and validated value copying meet
  current needs. No new abstract factories, builders or global singletons.
- Structural patterns: provider adapters, OSG import and focused subsystem entrypoints
  are useful boundaries. No demonstrated need for Composite or Flyweight.
- Behavioral patterns: undoable edits/snapshots, subscriptions and injected providers
  already provide the useful command, memento, observer and strategy capabilities.
  Keep those idioms without adding visitor or state-class hierarchies.

These are project-specific judgments based on the
[pattern catalogue](https://refactoring.guru/design-patterns/catalog), not claims
that Opsis implements every named pattern.

## Supported architecture

| Owner                  | Responsibility                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------- |
| Web session shell      | Account entry, return navigation and session expiry                                                     |
| Workspace composition  | Page selection and coordination of focused canvas components/hooks                                      |
| Board persistence hook | Ordered saves, revision reconciliation and polling; transport and recovery storage are separate modules |
| Playback hook          | Timers, narration subscriptions and cleanup; the player renders controls                                |
| API board workflows    | Prompts, client setup, generation/illustration policies, output validation and streaming                |
| API storage            | One SQLite connection, account data, owned boards and revision transactions                             |
| MCP                    | Explicit tools adapting to the board API, sharing the same pure edit rules                              |
| Shared schema          | Board contracts, history/edit operations, process metadata and strict legacy import validation          |
| Rust engine            | Contract, text, operations, evaluator and drawing modules behind the existing WASM entrypoint           |

Board document v2, process contract v3, current HTTP/NDJSON shapes, MCP tool schemas,
prompt text, and the WASM entrypoint are retained. CSS was split into six ordered
feature stylesheets; concatenated tokens and rule order match the previous file.

## Intentional removals and fixes

The disconnected 3D application, its renderer/state/UI trees, all four pipeline
packages, legacy primitive/UI packages, and exclusive tests/fixtures/dependencies
are retired. Existing Git history retains their source and obsolete screenshots.
The former visualize, explain, drilldown, OSG retrieval and token-share routes now
return normal 404 responses. Current board sharing is unchanged.

Legacy OSG JSON import remains strictly validated and tested. Historical SQLite
tables and records are left untouched; new databases no longer create those unused
tables. This change does not provide bulk migration or continued API access to
historical OSG records. Pre-account board ownership adoption remains supported.

Two corrections accompany the refactor:

- A diagram rewrite that changes both wording and icon now invalidates both old
  narration and drawings. Previously the narration branch returned before drawing
  cleanup. A regression test covers the combined edit.
- Engine build fingerprints now include nested Rust sources, file names and build
  logic, avoiding stale WASM after module moves or edits. Tests cover changes,
  additions, removals, renames and directory order.

## Verification

The pre-refactor baseline passed lint, typecheck and 821 tests in 76 files. Retired
feature tests were removed with their implementations; surviving import validation
assertions were preserved. Added coverage targets the actual App session shell,
account recovery, shared board edits, legacy data retention and build invalidation.

Required final gates are documented in [AGENTS.md](../AGENTS.md). Use the current
suite result when assessing coverage; a lower test count after explicit product
retirement is not a comparison of coverage percentages. No paid agent calls or
personal database mutations are required for these checks.

Local verification passed: production build, lint, typecheck, Rust formatting and
Clippy, 302 unit/API/schema tests across 42 files, 24 native Rust tests, and all 27
Chromium workspace scenarios. Vite still reports the existing large-chunk warning
for the application and lazy-loaded dependencies; bundle optimization is separate work.

## Native desktop host

The Linux desktop target lives in `apps/desktop`. React remains the canvas owner;
Go/Wails owns the window, local API, SQLite, process lifecycle, and MCP protocol.
The former Node API remains the browser-development target. Its request schemas,
provider arguments/version rules, attachment contract, and MCP catalogue were
extracted without changing their public contracts so both hosts consume them.

Native Go VMs execute those fixed TS contracts and workflows with explicit JSON
inputs and narrowly scoped native callbacks. They do not load user code. Shared
board rules remain in `packages/schema`; Rust/WASM remains the synthetic calculation
engine. Kokoro inference is the one packaged Node service, with its own runtime
and model cache. There is no general-purpose Node application server in the native
host.

The native boundary preserves session hashing, existing database tables, revisions,
tombstones, owner/public access, local-only agent keys, 40-entry history, explicit
model settings, proposal review, bounded repair, and cancellation. Database import
uses a consistent SQLite snapshot and never overwrites its destination. See
[desktop migration coverage](DESKTOP.md#feature-ownership-and-migration-coverage)
for verification, packaging and the remaining platform-specific limitations.

## Maintainability review — 2026-10-11

This pass applies the same small-change process to the current application:

- Move canvas drawing rendering into its own feature component, leaving pointer
  interactions, selection and history in their existing owner.
- Separate pure provider request/response mapping from HTTP execution, keeping
  explicit models, limits, cancellation and errors at the existing boundary.
- Use page-specific names for shared board internals and correct documentation of
  implicit single-page boards. Public exports and saved formats do not change.
- Name schema test files for the behavior they cover instead of a roadmap milestone.
  Share the repeated browser example-opening setup while keeping scenario assertions
  local. Give deterministic fuzz generation test-local state and name each distinct
  corruption case instead of repeating the same five cases 100 times.
- Share CI toolchain setup without changing versions, checks, runner coverage,
  signing permissions or release conditions. Consolidate desktop bundle definitions
  in `scripts/build-desktop-code.mjs`; remove the three private build wrappers after
  checking their callers and verifying byte-identical generated bundles.

Comments explaining invariants and platform constraints remain. Comment changes
correct misleading statements or document the boundary they actually describe.
No current product feature or meaningful test case is retired. The existing VPS
policy still pauses deployment when protected CI files change, pending operator
review; it is not relaxed as part of refactoring. Local results and platform limits
are recorded in [the current delivery](../GOALS.md#current-delivery).

## Workspace and host review, 2026-12-25

The baseline was `bd1e403`. The regressions below use saved boards, delayed responses,
demo diagrams and fake CLI runners. No live account is needed.

### Corrections

- **Selection and history.** Backspace reduced the email example from five concepts to
  four in both Manage boards and Info. Delete now requires a visible, editable canvas.
  Clearing selection on navigation would lose the reader's place. Info edits share undo
  and redo with the canvas, as the footnote test requires. Docked Chat still shows a
  live canvas, so typing in fields must continue to take precedence.
- **Heading.** With details open at 1280 × 720, only 680 pixels remained for the
  canvas and the toolbar covered Play. A container query reserves a separate row,
  and the collapsed title has a width limit on wider canvases. Raising the stacking
  order would obscure tools instead. Recheck the clearance if toolbar buttons change.
- **Test storage.** Node 26 supplied an undefined storage area in 62 failing tests.
  The web project's setup binds both storage areas to the test document. A global
  Node flag would depend on runtime versions and affect non-browser tests. Verify
  this setup again on a Vitest environment upgrade.
- **Codex.** Fake 0.163.4 probes produced the same generic installation advice on
  both hosts. The shared version error exposes only a numeric version and the series
  used by the matcher. Echoing stdout could disclose unrelated output. Unrecognizable
  banners keep the generic message. The allowlist is unchanged.
- **Library races.** Deferred reads let an earlier selection replace a later one in
  recovery, and a delayed initial listing erased newer entries. Sequence numbers
  protect opens and published lists independently. Serializing navigation behind
  obsolete reads would stall selection. Error and switching state must also follow
  the latest open, while saves remain queued.
- **Generation.** A delayed DNS answer overwrote the email board opened through
  search. The send captures the editing session and usage board, checks the session
  after waits and keeps the thread reply on its source board. Comparing page IDs
  alone fails on single-page boards. Reopening the same board invalidates the old
  session, while conflict recovery can change the ID in place. The browser test
  checks the destination again after reload.

### Structural decisions

- **Workspace.** The shell managed import previews, keys, camera timers, link trails,
  page placement and toolbar markup. Each now has its own hook, function or component.
  Import state stays mounted across routes. Moving it inside the canvas would lose
  pending reviews. Link focus follows navigation and document changes, so search,
  return links and hidden pages need coverage. Chat still coordinates thread saves,
  provider limits and composer state together to avoid passing these through a second
  large interface. A failed turn removes only its own unchanged provisional page.
- **Generation.** A decrementing attempt counter conflated page reads with retries.
  The shared workflow now separates demos, validation, request construction, answer
  parsing and failures. One read and one invalid-output repair are independent, with
  three calls at most. A generic retry wrapper could retry process failures or start
  another session. The combined test checks the digest in both prompt forms and the
  fresh-session flag. The desktop VM uses the same code.
- **Drawing and library UI.** Drawing properties and clipboard actions were mixed
  with pointer transactions. They now use the existing drawing state, leaving pointer
  capture and text focus together to protect one-step drags. Public loading and
  bulk selection have separate hooks in the library. Resetting selection on every
  filter change would discard hidden selections. Only visible IDs participate in moves.
- **Persistence.** Chat and account settings with usage have independent SQL and
  route consumers. Both stores receive the existing connection. Additional connections
  would split in-memory databases and transaction scope. Board mutations, image
  references and deletion stay together because their commits are coupled.
- **Native access.** Four signed-in reads repeated the same visibility rule, and
  four writes repeated transactional owner checks. The shared helpers retain route
  errors and local revision checks. Guest reads, discovery and editor writes have
  different permissions. Combining those would risk exposing private or archived data.
- **Routing.** The port builder always returns anchor, turn and exit. Typed tuples
  and two named reply stubs remove indexing assertions without changing operations.
  Arbitrary search indices still need runtime invariants. Default coordinates could
  silently change routes. Dense, drawing and small-drag tests cover the result.
- **Retirement.** Reference searches, including dynamic class construction and
  Go string calls, found six unused exports, eleven unused CSS families and nine
  empty placeholders. Removed only those, keeping shared selectors, the native
  limit workflows and historical documentation. Check both themes when changing
  neighboring rules.

## Library and model decisions, 2026-12-26

- **Recovery and receipts.** The tab can hold edits after the saved revision has
  advanced. Mounting the editor first would let autosave race the comparison.
  The recovery screen reads the current revision first and retains the local
  history in a private copy on conflict. Legacy migration bypasses the screen.
  Reload tests exposed a prior edit's Saved message during debounce. The status
  now checks the acknowledged snapshot instead of relying on a timer.
- **Page copies.** Editing a variation should leave its source and hidden link
  untouched. A deep copy with a fresh page ID preserves page-local references,
  unlike renumbering every concept. The shared operation reuses the existing
  page limit and a single board history entry. Keep hidden status in future copies.
- **Favorites.** Marking a board would expose a reader's choice and require write
  access. A private account setting instead stores IDs intersected with current
  listings. Concurrent settings updates can still race and unavailable boards
  consume slots until the star can be removed.
- **Page geometry.** A separate project database would duplicate permissions,
  links, recovery and undo. The optional versioned page scene reuses these paths.
  A lazy software renderer gives Chromium and WebKit the same picking rules
  without a GPU dependency. Pixel and part caps bound work. Large histories
  still compete with other board data for storage.
- **Construction.** Running generated scripts would bypass validation. The same
  bounded workflow on both hosts proposes declarative part changes, with one
  repair and a preview tied to the original scene. Tests cover invalid geometry,
  process failures and discard. Conversation context is transient to avoid mixing
  model edits with diagram proposals.
- **Assemblies and cuts.** Saving displaced vertices would change measurements
  during playback. Compute transforms from the rest pose and store only the
  parameters. Convex clipping keeps tool dimensions editable without a geometry
  dependency. It excludes nested operations. Tests check shared and opposing
  faces, drilled volume, derived dimensions and released drivers.
- **Motion.** An incremental physics loop would drift during scrubbing. Analytical
  joint motion evaluates pose and velocity at any time, with an explicit play
  action. Independent joints can pass through other parts. The fixed frame and
  slider tests protect travel and the saved rest pose.
- **Exchange.** Unbounded imported geometry would multiply through undo history.
  Store indexed, bounded mesh data and derive mass from signed tetrahedra. A
  round-trip failure exposed unmatched edges at clipped faces. Stitch those
  boundaries at export and normalize the poles. Check format samples again
  after changing precision or winding. Faceted output is approximate.

## Model assistant decisions, 2026-12-26

- **Editing a design.** The original provider schema only admitted primitives
  and told agents to leave complex solids alone. Replacing the whole model could
  drop unrelated parts or imported geometry. The shared batch applies partial
  edits by ID and validates references after all parts exist. Explicit clears
  distinguish unlinking from optional fields that strict providers return as
  null. Fake runners cover malformed links and the native schema conversion.
- **Inspecting results.** A model's text cannot reliably supply dimensions or
  mass after a cut. Typed requests use the viewport's solids and the inspector's
  calculations. Saved geometry stays at rest. Demo and provider requests share
  the same validation, including the playback limit. Estimates still depend on
  mesh quality and assumed material density.
- **Exchanging files.** A provider needs dimensions and placement to edit a mesh.
  Staging a bounded import locally avoids passing the file or its triangles to
  the provider. The name is visible. The inspector and review share readers and
  writers so their limits agree. A separate save click keeps export explicit,
  since discarding a preview cannot take back a downloaded file.

## Chat model discovery decisions (2026-12-26)

- **Discovery and privacy.** The two pickers used a fixed list and could miss
  newer releases. Both hosts now run the same metadata parser behind a members-only
  endpoint. An account JSON dump would expose identity data, so the endpoint
  returns validated display fields and never accepts paths or arguments. A
  provider may change its output format. Built-in choices and explicit IDs keep
  the picker usable when that happens.
- **Selection and suggestions.** Replacing an unlisted choice with the first
  reported model could change pricing. The picker keeps the ID and marks the
  discrepancy. Suggestions use reported efforts and avoid exhausted windows.
  Only the model and effort change on acceptance, so a CLI profile keeps its
  connection. An unlisted ID may still be rejected by the provider.
- **Usage and resets.** Fixture tests reproduced a weekly line lost to an
  optional day counter, an expired full session masking an active week, and
  Codex buckets missed or applied to another model with a similar name. The
  shared parser accepts the counter and keyed buckets, scopes versioned IDs
  exactly and retains family matching for names like Sonnet. Inferring quota
  from a plan name would break on account-specific limits, so missing values
  stay unknown.
- **Refresh ordering.** Delayed checks replaced newer streamed usage on both
  hosts. In the browser an older snapshot moved usage backwards, and a failed
  refresh left the check button disabled. Preserve fresher observations, cancel
  obsolete model lookups and enable another check after failure. Serializing all
  lookups would stall provider switches. Reports may still lag a login or key
  change until the next check, with a one-minute host cache.
- **Phone layout.** A 360 px viewport reproduced a usage panel starting 166 px
  off screen when the pill wrapped. Positioning the panel inside the composer
  footer lets CSS follow wrapping and resizing without guessing a second
  breakpoint. The panel may scroll for long reports. Browser checks cover both
  360 and 390 px and the refresh button.

## Adaptive canvas decisions (2026-12-26)

- **Visual choice.** A plate request produced a construction graph and the
  validator rejected real standalone plans. The shared prompt and schema let
  the provider choose, including on resumed turns. A keyword router would
  misread requests like “draw a flowchart”. Empty answers still need repair,
  with a narrow exception for validated edits to selected drawings.
- **Model review.** Chat previously had no route to the editable model.
  A client supplies a scene to opt in. The host omits local mesh triangles,
  validates proposed edits against that scene and returns a separate preview.
  Applying a combined graph and model replacement could silently lose unrelated
  edits, so a conflicting answer gets one repair. Each medium preserves the
  other. Grok CLI needs shorter instructions to keep an ordinary turn under
  its existing argument limit. Large boards can still reach that limit.
- **Playback.** A graph-only timeline left drawings and models inert.
  One page script drives the player and shared speech permissions. Anchors
  follow concepts, free groups follow their visible layers and the 3D stage
  excludes cutting tools. Dense sketches batch adjacent groups into at most
  32 steps. A second simulation timer could drift on pause or speed changes,
  so the same clock drives pose and progress. No playback data enters saves.
- **Framing.** A quarter-turn plate occupied a small fraction of the viewport
  when framed as a full revolution. Fitting the hinge arc at its endpoints and
  extrema keeps the camera still. A per-frame fit would hide motion. Tests
  check positive and negative sweeps around each axis against sampled poses.

## Wireframe town decisions (2026-12-26)

- **Line rendering.** A triangulated box has six unwanted face diagonals.
  Filtering coplanar edges leaves twelve edges even after rotation. Keeping the
  existing depth buffer for picking avoids losing the ability to select a face
  by clicking its interior. Very small or overlapping features can still be
  hard to distinguish. Only the Model editor persists the view.
- **Town generation.** Expanding 4,096 boxes into editable parts exceeds the
  64-part contract and multiplies history size. A bounded recipe takes under
  400 bytes in the scene test. Both hosts validate the same settings. The
  renderer derives boxes locally, behind any individual solids. The trade-off
  is group editing and no town geometry in solid exports.
- **Simulation.** A moving decoration would continue through a severed road.
  Both systems route on the same graph. Fixed steps and a 24-second window
  keep scrubbing repeatable. Packet conservation and route tests exercise both
  grid limits. Queued markers can overlap, so counters report the totals.
  The model is illustrative and assumes unlimited waiting space at a junction.
- **Requested content.** Instructions that only describe solids invite a
  long list of boxes. Chat and Model now propose a reviewed town patch.
  Simulation stays off unless requested. Demo uses a small vocabulary and can
  misread phrasing. A regression covers “one box per block” with no flowchart.

## Model inspection and proposal decisions (2026-12-26)

- **Mass and cuts.** A thin, off-center remainder put its calculated centroid
  outside the material. Following the numerical stability concerns in
  [Mirtich's mass properties work](https://people.eecs.berkeley.edu/~jfc/mirtich/massProps.html),
  we center signed tetrahedra on the remaining bounds. This keeps existing
  faceted measurements consistent with CAD files. Analytic primitive formulas
  would disagree with cut or imported geometry. Estimates still depend on mesh resolution.
- **Round trips.** General clipping made a concentric wheel and shaft exceed
  the 1,024-triangle import limit. Joining matching cylinder rims directly
  brought the sample from 1,334 to 384 triangles. Oblique or partial bores
  still need clipping. Raising the limit would increase history and import costs.
- **Visibility.** The renderer interpolates light across curved surfaces while
  retaining sharp caps. [Supersampling](https://learn.microsoft.com/en-us/windows/win32/direct3d11/d3d10-graphics-programming-guide-rasterizer-stage-rules)
  is bounded to two million pixels so large screens can get fewer samples.
  Refining the displayed surface separately keeps file sizes stable. For lines,
  stitching cut surfaces before [filtering flat edges](https://threejs.org/docs/pages/EdgesGeometry.html)
  removed 148 false segments in the drilled plate test. Caching edges and
  deferring the depth pass to a click saves work during orbit. Picking can
  still cost a full render.
- **Camera and pivots.** A 0.01 mm cube nearly disappeared at fit, an offset
  motor stretched a 100 mm view to 10,050 mm and an exploded rotor orbited its
  old center. The camera fits projected bounds, ignoring displacement along
  the rotation axis, and the preview translates each pivot with its part.
  Continuous fitting to the current pose would hide travel. Zoom keeps the
  point under the cursor or [pinch midpoint](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events/Pinch_zoom_gestures)
  in place. The zoom cap can limit inspection of a tiny part in a large assembly.
- **Agent checks.** Live proposals included a perpendicular hinge, a rotated
  bore, a motor on the shaft and a shaft too wide for its bore. Chat and Model
  now supply evaluated sizes and use shared XYZ rotation math for feedback.
  A [separating axis](https://www.geometrictools.com/Documentation/MethodOfSeparatingAxes.pdf)
  can prove two part envelopes are disjoint. Overlap alone cannot certify a cut.
  Only narrowly recognized English constraints on new parts get the extra axis
  checks. Feedback uses the existing single repair to avoid silently changing
  the design. Manual edits and existing separations remain possible.
- **Generation and demo.** A browser test reproduced Stop resubmitting the
  prompt as its button changed back to Submit. Cancelling the click default
  prevents a second request without a timer. Elapsed time remains visible
  when a provider sends no progress. In the offline demo, “no traffic or data
  packets” left four packets per tick. Normalizing that phrase preserves the
  small example vocabulary. More complex wording still needs a provider.

## Model physics and desktop packaging decisions (2026-12-26)

- **Contact geometry.** Bounds alone marked the inside of a bore as solid.
  A triangle hierarchy uses [separating axes](https://www.geometrictools.com/Documentation/MethodOfSeparatingAxes.pdf)
  for crossings and [winding numbers](https://libigl.github.io/tutorial/#generalized-winding-number)
  for containment. Exact radial tests handle round shafts and spheres because a
  rotating shaft and an inclined plane both exposed errors from polygon sampling.
  General curved intersections still depend on the calculation mesh.
- **Time.** A 0.01 mm obstacle can fall between rendered frames. A worker
  subdivides intervals using conservative movement bounds and refines the
  first hit. Fixed-rate sampling missed brief events. An explicit partial
  result bounds work on large meshes and grazing trajectories.
- **Loads.** Prescribed strokes could show a moving part without explaining
  the required effort. Signed tetrahedra give the axial inertia terms from the
  same geometry as mass. See [polyhedral mass properties](https://www.geometrictools.com/Documentation/PolyhedralMassProperties.pdf)
  and [Newton–Euler dynamics](https://publish.illinois.edu/ece470-intro-robotics/files/2026/10/ECE470FA26Lec15_new.pdf#page=4).
  Analytic responses let scrubbing reproduce playback without integrating
  from the start. Independent supports cannot predict transferred forces or impact.
- **Model review.** A live spring proposal preserved the force but disabled its
  effect. The shared prompt now explains zero unloaded travel. One bounded repair
  can correct an explicit request for loaded spring motion. Inferring a load
  response for every saved joint would change existing animations.
- **Windows packaging.** Hosted system tar crashed with exit 3221225477 while
  writing the runtime after the import check. Go’s archive writer handles the
  flat Windows deployment and has an extraction round trip and a write-error
  test. Other targets retain their existing link handling. The cache includes
  the writer source to prevent reusing an old archive. A retry alone would
  leave the same failing command in each cold build.

## Motion, impact and provider decisions (2026-12-26)

- **2D animation.** The existing player could highlight a drawing, but a ball
  stayed still. Optional keyframes on each mark survive the existing drawing
  edits, imports and undo history. A board-level list would leave dangling
  references after copying or deleting shapes. Pivots follow their own marks,
  so coordinated groups need compatible tracks.
- **Playback.** A short track crossed multiple keys in one frame. One elapsed
  clock feeds only animated SVG groups, including labels on the other layer.
  Separate CSS animations would lose synchronization when scrubbing or changing
  speed. The camera reserves the swept bounds once. A conservative circle for
  rotation can leave extra space. Hidden marks contribute neither time nor bounds.
- **Editing.** A blank channel inherits the previous key. Filling defaults
  into every field would change later motion when a reader edits an earlier key.
  The form keeps sparse values, rejects duplicate times and submits one undoable
  edit. Changing a preceding key can therefore change several later poses.
- **Choosing the medium.** Fake runners returned static art for a request to
  animate a selection. A live model returned a sketch for a dimensioned elastic
  column and another omitted the start of a requested fade. The shared workflow
  checks explicit requests and permits one correction. Forcing every answer to
  use a graph, 3D model or animation would break ordinary diagrams. Ambiguous
  requests still rely on model judgment. Grok's CLI exceeded 30,000 characters
  with both extensions, so it gets one and reuses drawing definitions.
- **Retiming.** A resumed Codex session emitted both a complete drawing list
  and a conflicting edit twice. For an animation edit to an existing sketch,
  the schema now offers only individual changes. Guessing which whole version
  wins could replace unrelated drawings. The parser still rejects conflicting
  answers. Redrawing everything on that turn requires explicit removals.
- **Rail impacts.** The original drop passes through a pad by design. An optional
  restitution setting enables analytic flight intervals and [momentum transfer](https://mechanics.ju.se/Kinetics/ImpulseMomentum.html).
  A per-frame solver would depend on playback speed. A separate sustained
  force solve avoids deriving peak force from the display rate. A [low-speed
  cutoff](https://box2d.org/documentation/md_simulation.html) terminates tiny
  bounces. Complex or ill-conditioned contacts can exhaust the bounded solve.
- **Simultaneous loads.** Reordering two fixed supports changed their readings.
  Equal shares remove the arbitrary order where rail geometry alone cannot
  determine the distribution. This ignores differences in support stiffness.
  Eight sliders exhausted a fixed iteration count. A trajectory-wide work limit
  now allows longer solves for small stacks without unbounded work. Endpoint
  rounding gets a narrow tolerance plus a closing-contact check.
- **Elasticity.** Reference cases cover [axial extension](https://emweb.unl.edu/NEGAHBAN/Em325/04-Extension-of-bars/Extension%20of%20bars.htm),
  [cantilever deflection](https://www.ce.memphis.edu/4122/notes/pdfs/beam_deflections_and_slopes.pdf)
  and [bending stress](https://web.mae.ufl.edu/uhk/strength.htm). Closed-form
  estimates fit a clamped rectangular beam. A general finite-element solver
  would need a mesh and boundary conditions the document does not contain.
  The preview bends sections without feeding magnified positions into impact
  tests or exports. Large deflections are outside this estimate.
- **CLI accounting.** Both hosts discarded a reported 54 cache writes. The
  shared reader now preserves a nonnegative count, including zero, and leaves
  missing data unknown. Inferring it from total input would double-count some
  usage. A compatible usage envelope alone cannot establish support for a
  new CLI release.
