# User guide

[Documentation index](README.md) · [Getting started](GETTING-STARTED.md)

## Explore and edit a board

Start with an example or ask a question in the **Chat** tab. Select a concept to read
its explanation. Drag icons to change their positions; use connection ports to
connect concepts. Select a connection to edit its label, color, or type.

Use **Arrange downward** to lay out a crowded diagram, **Read from top** for a
legible starting view, and **Fit diagram** for an overview. Undo and redo retain
up to 40 past/future states. A drag is one undoable action.

To give the canvas more room, tuck the workspace away: the sidebar button hides the
sidebar, **The big picture** folds into one line, **Hide canvas tools** shrinks the
toolbar to a single button. Board menus (**Share**, **Groups**, **Import**, **Export**)
drop down from the header and close on Escape or a click elsewhere. The toolbar
choice is remembered on this device.

The **Canvas**, **Chat** and **Info** tabs sit in the header, beside the board name.
Prompting lives in **Chat**; **Open chat** and **Explore this step** take you there.
Chat has a tab of its own: it takes the full page, with your saved threads listed
alongside. On wide screens (1100 px and up) you can instead choose **Chat beside
canvas** to dock it next to a live, editable canvas, so new concepts and proposals appear
while you talk; drag the chat's left edge to resize it and **Expand chat** to return to
the full page. The choice is remembered on this device. On narrower screens Chat always
takes the page. The reply in progress shows the agent's live activity and **Stop
generation**. A ready proposal appears as a card with **Review on canvas**, which turns
to the Canvas tab (or opens the review beside a docked chat). The Canvas tab shows a
pulsing dot while an agent works and **Review** while a proposal waits. A reply that
arrives while Chat is out of view marks the Chat tab and **Open chat**. **Info** reads
the page as a page of a book; see [Read a page in Info](#read-a-page-in-info).

Chat threads belong to your signed-in account, even on a shared board. They are
stored with that account on this Opsis instance, separately from board documents
and exports. Pick a saved thread from the thread menu (or the list beside an expanded
chat), or start a new one. Changing provider or model
starts a separate thread on the next request; selecting a saved thread restores
its provider and model. Chat creates and refines the canvas; it is not a separate
general-purpose assistant. A board can hold up to 30 threads per account. Delete
older threads when that limit is reached. Concurrent edits report a conflict instead
of overwriting another browser's thread; use **Reload threads** to continue.

**Long conversations.** Each request sends the current diagram, your new prompt, the
12 most recent messages and the thread's **notes**. The agent replies in a sentence or
three and rewrites the notes every turn: your goal, decisions, preferences, what you
accepted or discarded, and open questions. Each reply is marked **Applied**, **Awaiting
review**, **Partly applied** or **Discarded** once you decide, and the agent sees those
outcomes, so it does not propose a discarded change again. A thread never fills up: at
80 messages its oldest messages are condensed into the notes and the conversation
continues. Open **Thread notes** above the messages to read the notes or **Clear notes**.

With Claude or Codex connected through their CLI, each thread also keeps that CLI's own
saved session, so the agent resumes with its full earlier context rather than a summary.
The chat footer says so. The session belongs to your account and the thread; another
account can never resume it. After 16 turns a fresh session starts, with the thread's
notes carrying the context, which keeps resumed context and cost bounded. If a saved
session cannot be resumed, the message fails without a retry and says so; send it again
to continue from the notes. The CLI keeps the session's transcript in its own store on
the machine running Opsis (for example under your home directory). Deleting the thread,
or its board, also removes the transcripts of every session the thread used; your other
CLI sessions are untouched. API connections and the other CLIs rely on the notes
and recent messages.

**Compact** (the folding icon above the conversation) trims a long thread on demand: older
messages fold into the notes, the latest exchange stays, and the next reply starts a fresh CLI
session that reads the notes instead of resuming the long transcript. Use it when replies slow
down or a thread has wandered; **Thread notes** shows that the thread was compacted.

**Agent access and fast mode.** Claude's and Codex's CLIs run **Restricted** by default: no
tools, skills, plugins or personal settings, reading only your uploads. In **Model settings →
Agent access** you can choose **Full access** for that agent instead: it then runs with its own
settings, skills, plugins and MCP servers (including the Opsis MCP server if you set it up), with
every tool and no permission prompts, so it never stops to ask. It acts as the user running
Opsis and can run commands and change files, so use it on boards you trust: board text, imports
and uploads can carry instructions written by someone else. A full-access request may run for up
to ten minutes, and it still answers with a diagram or proposal you review as usual. **Fast
mode** asks the CLI for its faster output where your account has it, usually at a higher price.
Both choices belong to the agent, are saved to your account, and show as **Full access** and
**Fast** badges in the chat while they are on. The desktop app and a local install allow full
access; a [personal server](SERVER.md) allows it only when its operator sets
`OPSIS_AGENT_FULL_ACCESS=1`.

In a concept's details, choose **Linked board** to connect it to another saved
board. Linked concepts carry an arrow badge. Double-click one, or choose **Open
linked board**, to follow it; **Back to previous board** returns to your source.
The header's **Linked from** menu lists incoming links from boards you may read.
Private source boards remain hidden from other accounts. Regeneration preserves
links on concepts whose IDs remain; agents can explicitly set or clear links with
`opsis_update_concept`.

Agent proposals for an existing board are reviewed before application. Compare
**Proposed** and **Current**, then choose **Apply reviewed changes** or
**Keep current board**. Use the change checkboxes to accept only part of a proposal.
A selection with broken dependencies cannot be applied. Reading existing explanations
does not make a model call.

Pin a concept's position in its details panel to retain it during rearrangement.
Use **Connect to** and **Edit connection** for keyboard connection creation,
reconnection and port editing. Add branch conditions and descriptions in connection
details. **Settings → Agents and models** contains named profiles, CLI diagnostics,
limits and reported usage; **Appearance** sets the interface's look.

**Settings → Appearance** chooses light, dark or System (follow your device), a
background palette for the page, panels and sidebar (Sage, Neutral, Warm, Cool or Dusk),
an accent colour and fonts. **Custom** accepts any colour from the picker or as hex;
Opsis darkens or lightens it as needed so text on and in it stays readable in light and
dark, and primary buttons' gradient follows the accent. Changes apply at once and are
saved to your account, so other browsers open with the same look; this browser also
keeps a copy so the look appears before you sign in. A choice made in a browser before
appearance followed accounts is copied to the first account that signs in there and has
none; another account never inherits it. **Reset to default** returns to System, Sage,
Evergreen and Signal.
See [model and canvas controls](P1-CONTROLS.md) for details and limitations.

## Draw on the canvas

Beside the icon diagram you can sketch directly on the canvas: floor plans, walls,
equipment outlines, zones and annotations, so one board can combine a process flow
with engineering or architectural drawings. Press the pen button at the left of the
canvas to show the drawing tools:

- **Diagram** (Esc) returns to normal canvas use: moving concepts and connecting them.
  Drawings stay visible but cannot be clicked in this mode.
- **Pen** (P) draws freehand. **Line** (L), **Arrow** (A), **Box** (R), **Ellipse** (O)
  and **Dimension** (D) draw straight shapes that snap to half a grid square. Hold Shift
  for horizontal, vertical or 45° lines and for squares and circles; hold Alt to place
  points freely.
- **Text** (T) places a label and opens it for editing.
- **Dimension** lines show their length in grid units (one fine grid square is 1 u)
  unless you give them a label such as `3.2 m`. Set the board's scale to measure in real
  units instead (see below).
- **Select drawings** (V) picks a drawing to move, restyle or delete (Delete key).
  Shift+click adds or removes drawings from the selection, and dragging across an empty
  part of the canvas selects every drawing the rectangle touches. Ctrl/⌘ A selects them all.
  Dragging any selected drawing moves the whole selection.
- **Resize handles** appear around one selected box, ellipse or freehand stroke, and at both
  ends of a line, arrow or dimension. Drag one to reshape it; it snaps like drawing does,
  Shift keeps a corner drag in proportion and Alt places it freely. Dragging a corner of a
  text changes its letter size, keeping the opposite corner in place.
- **Rotate** with the round handle above a selected shape or group of selected drawings;
  hold Shift to turn in 15° steps.
  A box, ellipse or text also has a **Rotation (°)** field for an exact angle, and
  **Rotate 90°** turns the selection by a quarter turn. With several drawings selected, they
  turn together about the centre of the whole selection, keeping their layout, and
  **Turn selection (°)** turns them by any angle; attached drawings stay attached and locked
  drawings stay put. Each handle drag is one undoable action. A rotated
  shape keeps its handles along its own sides.
- **Copy and paste**: Ctrl/⌘ C, X and V copy, cut and paste selected drawings, also into
  another board or browser tab. Ctrl/⌘ D, or **Duplicate**, copies them in place. Copies land
  one grid square down and right, keep following their concept on the same board, and are
  never locked.
- **Eraser** (E) removes every drawing it touches during one sweep.

The panel beside the tools chooses ink, solid/dashed/centre-line style, weight and
a translucent fill. With a drawing selected, the same controls restyle it, and
**Moves with** attaches it to a concept so that it follows the concept when you drag
or rearrange it. Lines and shapes are painted beneath icons and arrows; text and
dimension labels stay on top so they remain legible.

With a drawing selected, the panel also sets its **Opacity**; shapes with an inside take a
**Fill ink** and **Hatch** (diagonal, cross, horizontal, vertical or dots, for section cuts
and materials); lines, arrows, arcs and paths take **Start** and **End** markers (arrow, dot
or bar); and text can be aligned left, centre or right, made **Bold** or given a
**Backdrop**. Agents can also draw closed polygons, arcs through three points, curved paths and
ready-made symbols such as doors, resistors, valves and pumps. Drawings an agent grouped (a
placed symbol, say) are picked, dragged and restyled together.

With several drawings selected, the panel restyles, attaches, moves to a layer, locks or
deletes them together. **Lock** keeps a drawing from being moved, resized, restyled, erased
or deleted. A locked drawing can still be picked, so you can unlock it.

**Layers and scale** (the stacked-sheets button in the tool column) opens two settings:

- **Scale** says what one grid square measures, for example `0.5` `m`. Unlabelled dimension
  lines then read in metres (or feet, millimetres, or any unit you type). **Use grid units**
  returns to `u`.
- **Layers** group drawings, for example walls, services and notes. New drawings go on the
  layer marked with the radio button. The top of the list paints on top. Each layer can be
  renamed, moved up or down, hidden or locked. A hidden layer is left out of the canvas and
  of SVG/PNG exports. A locked layer cannot be picked or erased. Deleting a layer moves its
  drawings to the base layer rather than deleting them.

Each finished shape, move, resize, restyle, paste, eraser sweep and layer or scale change is
one undoable step. Drawings, layers and the scale are saved with the board, included in
SVG and PNG exports and JSON files, and shown read-only to public viewers. A drawing
attached to a concept that a follow-up removes stays where it was drawn.

**Sketches from chat.** The chat agent adds a sketch beside the diagram whenever it judges a
picture makes the answer clearer: floor plans, layouts and equipment arrangements, but also
charts, timelines, cross-sections or a labelled picture of a thing. It always does when you
ask it to sketch or lay something out. A sketch can have up to 120 drawings, which go on their
own **Agent sketch** layer. While the agent writes its answer, each drawing appears faintly on
the canvas as soon as it is valid. Claude's CLI streams drawings one by one; Codex's shows
them together when its message is written; other providers send the whole answer at once. Nothing is saved until the full answer is validated and you review it.
On a follow-up the agent changes an existing sketch by edits: it sends only the drawings it
adds or replaces and the ones it removes, and keeps the rest exactly as they were.
On a new diagram, a free-standing sketch is placed to the right of the concepts (while it
streams it shows where the agent drew it); parts of
it can follow particular concepts. On a follow-up the agent is shown its own sketch and the
board's scale, and any change to its sketch appears as one item in the proposal review.
Lock or hide the Agent sketch layer to keep the agent from seeing or changing it. Edit or
restyle the sketch like any other drawing.

**Drawings in focus.** Your own drawings stay private unless you put them in focus. Select
drawings (or select a concept that has drawings attached) and then write in Chat: the
composer shows **Focus: N drawings selected**, and those drawings are sent with your
message as what it is about. The agent may propose changes to exactly those drawings;
they appear in the review as **Change your selected drawings**, and nothing changes until
you apply them. Drawings on hidden or locked layers, and locked drawings, are never sent.
Choose **×** on the focus to keep the drawings private for that message.

**Drawing first.** When drawings are in focus, a drawing tool is in hand or your message
asks for a sketch, plan or layout, the agent works drawing-first: the sketch becomes the
main result, with labels and real dimensions when the board has a scale, and the concepts
stay as they are unless you ask otherwise. The **Drawing first** button shows the current
choice; press it to switch, and **Automatic** to return to the automatic choice.

External agents connected over MCP can read and draw with `opsis_add_drawings`,
`opsis_update_drawing` and `opsis_remove_drawings`, and set the scale with
`opsis_update_board`. They cannot change anything you have locked, or hidden.

## Save and organize projects

Select a regular collection in **Boards**, then open **Share or export**. You can
make all of its current boards public/private or invite/remove an editor across
all of them, including archived boards. Adding a board later does not change its
sharing settings. Making a board private does not revoke existing editor access;
use the separate removal action. If any board or the collection membership changed
since your page loaded, the entire sharing action is rejected: refresh and retry.

**Export collection bundle** includes board content, notes, sources and tags, but
not chat threads, account preferences, credentials or revision history. **Import
collection bundle** creates a new collection with new private boards and empty
undo histories. Links between exported boards point to the imported copies; links
outside the bundle are removed. Bundles support up to 100 boards and 16 MB.

**Export read-only HTML** produces one offline file with diagrams, explanations
and internal board links, page by page for boards with pages. Pages hidden from viewers are
left out unless you tick **Include pages hidden from viewers**; the bundle always keeps every
page. **Print walkthrough / Save PDF** opens the browser's
print dialog; choose its PDF destination to save a PDF. The HTML file can also be
opened in a browser and printed. Exports contain the collection's notes and
sources, so review that content before sharing the resulting file.

Boards autosave. Wait for **Saved** to confirm that the API accepted your changes.
Use **Manage boards** to create, search, open, rename, or delete boards. Deletion
requires confirmation and removes that board's history; export a JSON backup first
when you need to retain an editable copy.

Open views connected to the same API synchronize saved changes. Unsaved work also
has account-scoped browser recovery. This is local persistence, not hosted cloud
backup. See [persistence details](PERSISTENCE.md).

### Review unsaved changes

When a tab closes before a save finishes, reopening Opsis in the same account may show
**Review unsaved changes**. Expand a difference to compare the saved and local values side by
side. On a phone they stack vertically. The counts above them show how many undo and redo
steps each version has.

- **Resume editing** continues on the original board when its saved revision still matches
  yours, or when the first save never reached the server.
- **Recover as separate copy** gives your edits and history a private board of their own.
  Use this when another person changed the board or you lost access to the original.
- **Use saved version** asks you to confirm before it discards local edits and their history.
  Choose **Cancel** to keep comparing.

If the service is unavailable, Opsis labels the last snapshot on this device. Choose
**Check again** after reconnecting, or recover a separate copy and wait for **Saved**.

### Favorite boards

In **Manage boards**, select the star beside one of your boards, a public board or an
editing invitation. Select it again to remove the favorite. Use **Favorites only** in
**My boards** with your existing search, collection and tag filters.

**Home → Favorite boards** shows the six most recently starred boards first. Choose
**Show all** for the rest. Your account can keep up to 100 favorites on the same server.
Stars are private and leave the board's revision and permissions unchanged. Home only
shows favorites in your current listings. Archived boards, deleted boards and boards
that are no longer shared with you disappear from Home when the lists reload.

## Build a model

Choose **Model** on a page and enter **Build a table** with **Demo · local**.
Inspect the preview and choose **Apply model**. Switch between Model and Canvas
to work on the same page. See the [3D guide](MODELS-3D.md) for measurements,
solid operations, mechanisms and CAD files.

## Reuse a template

1. Open **Manage boards → My boards**.
2. On the source board, choose **Save as template** and enter a template name.
3. Open **Templates** and select the saved template.
4. Enter a new project board name and choose **Create from template**.

Templates preserve board content, layout, and appearance privately for your account.
Each use creates an independent private board with fresh history. Editing or
deleting the source does not change its templates. Deleting a template leaves
existing project boards intact.

## Group boards into collections

In **Manage boards → My boards**, choose **New collection** and name it (for
example, “Networking”). Use the folder button on a board card to move it into a
collection, or select a collection before **Create board** to start the board
there. The chips above the list show **All boards**, **Unfiled** boards, or one
collection, with a count for each. Rename or delete the selected collection from
the actions below the chips; deleting a collection keeps its boards.

To move several boards at once, choose **Select boards**, tick the boards (or
**Select all shown**), pick a collection under **Move to** and press **Move**.
Only boards shown under the current chip, tag and search are moved. The library's
address remembers the selected collection, so a reload or bookmark opens it again.

On **Home**, **Recent boards** shows each board's collection. When you have
collections, chips above the list narrow it to one, and **All in …** opens that
collection in the library.

Collections are private to your account and do not change a board's content,
history or sharing. See [collections](PERSISTENCE.md#collections). Agents connected
over MCP can list and create your collections and file your boards with
`opsis_list_collections`, `opsis_create_collection` and `opsis_file_board`.

Add tags with the tag button on a board card, then **Filter by tag**. A **smart
collection** keeps itself up to date from a rule — for example, every board tagged
“exam” that changed in the last 30 days. See
[tags and smart collections](PERSISTENCE.md#tags-and-smart-collections).

## Search all boards

Open **Search** in the sidebar, or press **Ctrl K** (**⌘ K** on macOS) anywhere.
Type at least two words or characters: Opsis finds concepts whose label, summary,
explanation, notes, sources or outgoing connection labels contain every word
(ignoring case and accents), plus board titles, descriptions and group names.
Labels and titles rank first. Select a result to open its board with that concept
selected. Search covers boards you own or were invited to edit; archived boards and
other people's public boards are not searched. Agents can use the same search with
the `opsis_search_boards` MCP tool. Search matches words, not meanings.

## Turn a board into pages

A board can hold up to 30 pages, each its own canvas with its own concepts, arrows and
drawings, like the pages of a book or the slides of a pitch. The board's name, look and
scale are shared by every page.

- **Add page** in the canvas's bottom-right corner turns a one-page board into a book and
  opens the new page after the current one.
- **Duplicate page** beside **Add page** copies a single canvas. For a book, open the page
  list and choose **Duplicate page** on the row you want. The copy opens immediately after its
  source with its own link. It retains the drawings, connections, notes, footnotes and hidden
  status. Try a change on the copy without editing the original. **Undo** reverses duplication.
- Turn pages with the arrows beside the page number, or press **Page Down** and **Page Up**.
- Open the page list (the page number and title) to go to any page. Owners and editors can
  also rename a page (click its name and type), reorder and delete pages there.
- On a board with several pages, the big picture names the page on screen.
- Every edit, including adding, moving or deleting a page, is one undoable step. Undo turns
  back to the page it changes, so the change is always in view.

Search and **Linked from** look at every page and open the page that matched. **Compare
boards or saved revisions** compares page by page: pages added, removed, renamed, hidden or
moved, and each page's own changes. A reload brings you back to the page you were on.

**Export** has a **This page / All pages** choice on a board with pages. **All pages** stacks
every page, each titled, in one PNG, JPEG or SVG picture, and gives Markdown notes a section per
page. The editable `.json` file always holds every page.

Chat answers on the page you asked from, even if you turn the page while it works; turning
pages waits while an answer is in progress or under review. To build a deck, choose **New pages**
beside **Drawing first** before you send: the answer goes on new pages after the current one,
each named for its content, and the board keeps its name. One answer can write several pages
(up to nine) when the request calls for them, such as "a five-page pitch" or "an overview, then
each stage on its own page"; otherwise it writes one.

One chat thread serves every page. Each message on a board with pages tells the agent which pages
exist (their numbers, titles and first concepts) without sending them all. Type `@` in the chat
box (or press the **@** button) to pick a page: `@page3` sends that page in full, so the agent
can build on it or compare with it while changing only the page you are on. When the agent needs
a page you did not mention, it can ask to read up to four pages once per message; the server
sends them from the board and the reply lists them as **Read page …**. Pages nobody needs are
never sent, which keeps each request small. Choose a page chip under a message to open that page.
Agents connected over MCP can read, fill,
add, rename, reorder, hide and remove any page (see the [MCP guide](../apps/mcp/README.md)).

### Hide pages from viewers

In the page list, the eye button **hides a page from viewers**; a hidden page shows a
crossed-out eye. You and invited editors still see it, marked with that eye. People who only view the board do not see it at all:
the server never sends them the page, its title or its link, and page numbers count only
the pages they see (1 / 3, not 1 / 4). This lets you pitch an idea while keeping pricing
or follow-up pages to yourself. At least one page stays visible.

To show a hidden page to someone, copy **that page's link** from the page list
(`…/canvas?board=<board>&page=<page>`) and send it. Anyone who can view the board and opens
that link sees the hidden page as well, and it opens at that page. **New link** changes the
page's link, so links you sent earlier stop showing it.

## Read a page in Info

The **Info** tab reads the page on the canvas like a book: its title, the text you wrote for
it, then each concept in reading order with its icon, summary and explanation, where it leads,
and your footnotes. On a wide enough window the book lies open: two facing pages either side
of a spine, each shaped like a book's page, with the board's name and the page's title as
running heads and page numbers at the foot. The page's text flows from one book page to the
next; the toolbar shows which pages are open (for example **3–4 of 7**). Narrow windows and
phones read it as one scrolling page, and writing always uses that single page.

Info and the canvas always show the same page. Turn with the arrows in the Info toolbar, the
folded corners, **←** and **→** while the book has focus, or **Page Up** and **Page Down**
(which move a whole board page). In the open book a leaf turns over the spine; after the last
book pages of one board page comes the next board page, and turning back from a board page
opens the previous one at its end. Moving to a link, a button or a footnote on other book pages
(by Tab or a footnote number) turns to them. Turns are instant if your system asks for reduced
motion. **Show on canvas** under a concept opens the canvas with that concept selected.

Owners and editors can write on the page:

- **Edit text** opens the page's text. It is plain text: leave a blank line between
  paragraphs. **Link** inserts a link; only `https://`, `http://` and `mailto:` addresses are
  accepted, and links open in a new tab without passing on where they came from. Text that
  only looks like a link, such as `[x](javascript:…)`, stays as written. **Picture** adds a
  PNG, JPEG, WebP or GIF picture with a description, which is read aloud by screen readers and
  shown as its caption. **Save text** saves it (Ctrl / ⌘ Enter); Escape cancels. A page's text
  can be up to 8,000 characters with up to 12 pictures.
- **Add footnote** under a concept, or **Add a footnote** under **Notes**, writes a short note
  (up to 600 characters, links allowed) on any object of the page: a concept, a connection, a
  group, a drawing or a group of drawings. Notes are numbered as a reader meets them; the
  small numbers beside a concept jump to its notes. If the object is later removed, its notes
  stay under **No longer on this page** rather than being lost.

Each save is one undoable step, like a canvas edit (**Undo** and **Redo** are in the Info
toolbar too). On the canvas, an object with footnotes carries a small gold marker with their
numbers: on a concept's icon, beside a connection's label (or at its middle), after a group's
name, and at the top-right of a drawing or drawing group. Selecting a concept lists its
footnotes in its details, with **Read in Info** to open them there. Chat answers never see or
change the Info, and keep it when they rewrite the diagram. Agents connected over MCP can read
it and write the page's text and footnotes (see the [MCP guide](../apps/mcp/README.md)).
Search finds words in it, comparisons list its changes, Markdown exports include it, and a
collection's web page and printout include it with its pictures.

Pictures are re-drawn in your browser before they are uploaded, so only their pixels are
kept; metadata such as a photo's location is dropped. Each is stored once with the board
(at most 2 MB and 2,400 pixels a side), not in the board document, so undo history and saved
revisions do not copy it. Anyone who can read the board can see its pictures, including
people opening a shared link; copies of the board keep them. An **Editable board** file and a
collection bundle carry their pictures too, so importing them on any Opsis server shows them.
Importing uploads each picture again; one whose contents do not match its name is skipped and
reported.

The **Text settings** button (the T in the Info toolbar) picks the reading typeface (Book,
Interface or Plain) and size; they are saved with your account under **Settings →
Appearance → Reading**. People who only view the board read the same pages, without the
writing tools: signed-out visitors and guest accounts choose **Info** beside **Canvas** at
the top of the shared view.

## Share a board

A board is private by default: only you and editors you invite can open it. Choose who
else can open it under **Sharing** on the canvas's **Look & details** page. In the board
library, the sharing button steps through the same three choices.

| Sharing                  | Who can open it                                                                                                                    |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Private**              | You and invited editors.                                                                                                           |
| **Anyone with the link** | Anyone who has its link, including people without an account. It is not listed anywhere. Like Google Docs' “anyone with the link”. |
| **Public**               | Anyone with the link, and every account on this Opsis server, where it is listed under **Boards → Public boards**.                 |

**Copy link** gives the board's address. Someone who is not signed in sees a read-only
view: the live canvas of each page to pan and zoom, **Play the process** with its narrator,
the pages to turn, and the concepts with their explanations. Signed-in viewers open it in the
full canvas, where they can also save their own copy. Someone who opened a hidden page's link
keeps seeing that page in the same tab, after reloads too. Nobody but you and invited editors can change your
original, and viewers never receive hidden pages or your undo history. Making the board
private again closes an open guest view on its next refresh and leads to sign-in.

Anonymous visitors and restricted guest accounts receive saved changes automatically while
the tab is visible. Unchanged refreshes preserve playback. When the document changes, the
player closes and **Play the process** starts the updated script. Returning to a hidden tab
refreshes access and content before the next scheduled check.

On a desktop install or a local development server, the link only works on your own
computer. To share with people elsewhere, run Opsis as a
[personal server](SERVER.md) behind HTTPS. See also
[accounts and sharing](P2-WORKFLOWS.md#shared-editing-on-one-server).

## Play a process

Choose **Play the process**, then use play/pause, step controls, or the timeline to
follow the sequence. The narrator settings offer available natural or device voices.
**Illustrate** requests animated concept drawings; with a real agent this is a
separate model call. Closing the player returns to the editable canvas.

For supported synthetic terminal flows, edit **Sample data → Update sample** to
recalculate previews. These calculations do not execute displayed commands or read
files from your computer. See the [process engine](PROCESS-ENGINE.md).

### Animate a drawing

In **Chat**, select **Demo · local** on a fresh page and ask **Animate a 2D bouncing ball**.
Open **Canvas → Play the process** and press **Play**. Scrub to 1.00 s to see the ball
touch the floor. Close the player and ask **Make the animation slower**. Review the
change on Canvas and apply it. The bounce now happens at 2.00 s and ends at 4.00 s.
The saved board and shared link both replay the same path.

With a connected agent, describe the objects, timing and what should stay still.

> Animate a 2D wheel with four spokes. Rotate the spokes clockwise once in four
> seconds around the hub. Leave the stand and ground still. Fade in a short title
> over the first second. Use Play the process with no flowchart.

**Edit the motion.** Open the drawing tools, choose **Select drawings**, pick one
drawing and expand **Animation**. Choose a keyframe or add one. Set its time and
the values you want to change. Submit the change and reopen the player to see it.
Each submission is undoable. You can also select a drawing and describe its motion
in Chat. A proposed edit to your selection needs review.

- X and Y are offsets from the original drawing in canvas units. Positive Y goes
  down. Turns are clockwise in degrees, so 720 makes two full turns. The pivot is
  an offset from the center of that drawing. A group can move together by giving
  each member the same displacement and times.
- Scale and opacity start at 1. To fade in, set opacity to 0 at time 0, then to
  1 at the desired time. Blank properties carry forward from the preceding key.
- **Linear** moves at constant speed, **Smooth** eases in and out, and **Hold**
  jumps at the destination time. Each drawing accepts up to 32 distinct keys over
  120 seconds, with at least one key after zero. Shorter tracks hold their final pose.
- Visible drawings share one clock. On mixed pages the diagram plays first and
  the 3D model follows the drawing animation. Step controls visit up to 32 intervals.
  The scrubber and continuous playback use every keyframe. Closing the player
  restores the original drawing. Hidden layers remain hidden.
- Save the board or export editable JSON to keep motion. Still image exports show
  the authored drawing. Keyframes describe visual motion. Use [3D physics](MODELS-3D.md#replay-impacts)
  for calculated contact impulses and loads.

## Import and export

Use **Import** for saved board JSON, legacy OSG, text/Markdown or a legacy database bundle. Inspect the preview before creating private copies. From **Export**:

| Format                   | Use                                                  |
| ------------------------ | ---------------------------------------------------- |
| Editable board (`.json`) | Back up board content or import it later.            |
| Vector image (`.svg`)    | Share a scalable diagram.                            |
| PNG image (`.png`)       | Share a raster diagram with transparency support.    |
| JPEG image (`.jpg`)      | Share a raster diagram suited to email or documents. |
| Markdown notes (`.md`)   | Read the concepts and connections as text.           |

Exports contain the board's content; check them for sensitive information before
sharing. Image and Markdown exports are not editable board backups. A board you filed in
a collection names that collection in its `.json` file, beside the board itself. Importing
the file files the new board in your collection of that name (ignoring case), creating it
if you have none; the import preview says so.

## Connect a coding agent

Create a revocable key under **Account → Agent keys**, then follow the
[MCP setup guide](../apps/mcp/README.md). Keys are local-only and act as their owning
account. Keep them out of Git commits, public issues, and screenshots.

## Groups, sources and collaboration

Use **Groups** in the board header to create nested groups, optionally
show outlines and collapse sections. Groups preserve the underlying concepts and
layout. Add personal notes and HTTP/HTTPS sources in concept details.

Owners grant/revoke editing to existing accounts under **Share** in the board header. Invitees
open boards from **Boards → Shared with you**. This works on one local Opsis server;
link and public sharing alone remain read-only. Idle views synchronize revisions, and
conflict recovery preserves unsaved edits. **Compare boards or saved revisions**
in Boards compares content and layout without changing either version.

See [P2 workflows](P2-WORKFLOWS.md) for exact import limits, templates, streaming
previews, collaboration behavior and persistence details.
