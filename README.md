# Opsis

[![CI](https://github.com/Pyp-3/Opsis/actions/workflows/ci.yml/badge.svg)](https://github.com/Pyp-3/Opsis/actions/workflows/ci.yml)

**See what you mean.** Turn questions into editable diagrams, sketches and 3D models. Play a process step by step.

[Download](https://github.com/Pyp-3/Opsis/releases) · [Getting started](docs/GETTING-STARTED.md) · [Documentation](docs/README.md) · [Roadmap](GOALS.md)

## Demonstration

Try it without an agent subscription or model calls:

1. Create a local account and open **An email’s journey** from Home.
2. Select an icon to explore it. Drag concepts to rearrange the flow.
3. Choose **Play the process**, or export your diagram to share it.

![Opsis displaying the built-in email journey as an editable diagram](docs/images/demo-canvas.png)

_Follow the connections, then select a concept for its explanation._

![The email journey with a concept selected and its explanation open](docs/images/demo-details.png)

## What you can do

- Generate and refine diagrams with Claude/Codex CLIs or Kimi, Grok and Antigravity APIs/CLIs; review proposed changes before applying them. Chat and Settings discover models and supported effort levels from the selected connection. Chat shows reported Claude and Codex plans, remaining usage and resets per model. Built-in choices and custom IDs remain available offline. The web and desktop apps support Codex 0.180.x. If they detect an unsupported Codex version, they show its number and the accepted series. See [provider setup and limits](docs/PROVIDERS.md).
- Save model profiles and fallback choices to your account; switch to a fallback explicitly without automatic retries.
- Chat can choose a standalone sketch, a [2D animation](docs/USER-GUIDE.md#animate-a-drawing), a process diagram, or an editable [3D proposal](docs/MODELS-3D.md#start-in-chat). **Play the process** follows connections, moves animated drawings and runs saved mechanical joints. On mixed pages use **Show 3D** and **Show 2D** to switch views.
- Use **Canvas** for the current page and live generation progress, and **Chat** for private per-account threads tied to each board and provider/model. Threads continue indefinitely: the agent keeps running notes, sees whether you applied or discarded its proposals, and Claude/Codex CLI threads resume their own saved sessions, whose transcripts are removed when the thread is deleted. **Compact** folds a long thread into its notes and starts a fresh session. One thread serves every page: the agent gets a short index of the board's pages, `@page3` sends a page in full, and the agent can ask the server to read up to four more pages per message. Claude and Codex can run **Restricted** (the default) or with **Full access** to their own tools, skills, plugins and MCP servers without permission prompts, and in their **Fast mode**. Chat opens as its own full-page tab; docking it beside a live canvas is an option on wide screens. **Info** reads each page like a page of a book, in step with the canvas and with a page-flip: the page's concepts in order, plus text you write with safe links and pictures, and numbered footnotes on any object of the page.
- Link concepts to other boards, follow them and return; see incoming links from boards you can access.
- Edit connections, collapse groups, attach notes and sources, and reuse boards as templates.
- Edit synthetic process samples and inspect calculated results without a model call; playback keeps data motion synchronized and pauses it outside the visible view.
- [Model a miniature town](docs/MODELS-3D.md#build-a-wireframe-town) in Chat or **Model → Add town**. Start with a simple wireframe grid, then add cars and packets to see how traffic changes when a crossing closes. Save up to 4,096 buildings as a single repeatable layout.
- [Build a 3D model](docs/MODELS-3D.md) on any page. Try **Build a steel hinged bracket, simulate at 1 s and show mass** in the local demo. Review assistant edits, pinch to zoom or frame one part, inspect assemblies and save STL, DXF, GLB or parts CSV files.
- Try **Animate a 2D bouncing ball** in Demo Chat. Open Canvas, choose **Play the process**, then play or scrub. Ask **Make the animation slower** to review a four-second version.
- Try **Build a drop test** in Chat to [inspect collisions](docs/MODELS-3D.md#check-forces-and-contact). **Build a bounce test** adds [rebounds and load transfer](docs/MODELS-3D.md#replay-impacts). **Build a cantilever** shows [deformation and stress estimates](docs/MODELS-3D.md#inspect-elastic-deformation).
- Sketch on the canvas beside the icons, for example floor plans, outlines, arrows, labels and dimension lines, to combine process flows with engineering and architecture drawings. Select several drawings, resize them with handles and rotate a selection with its on-canvas handle (several turn together about their shared centre; Shift snaps to 15° steps), copy and paste them between boards, organise them on layers that can be hidden or locked, and set a board scale so dimensions read in real units. The chat agent adds a reviewed sketch on its own layer whenever a picture helps (up to 120 drawings), which appears on the canvas as it streams in and changes by small edits on follow-ups; select your own drawings to put them in focus and the agent works drawing-first and proposes reviewed edits to exactly those. Drawings can also be curved paths, polygons and arcs with fill inks, hatching, opacity and arrow, dot or bar ends. Agents connected over MCP can draw too: they place ready-made symbols (doors, circuit parts, valves, pumps and more), move, scale, mirror, align and repeat groups of drawings, and look at a rendered picture of the board to check their work.
- Reviewed agent sketches move as complete pieces to avoid concept icons and labels; new concepts and routed connections reserve visible drawing text and blocks. **Arrange downward** rechecks placement without changing drawing ownership or locks, and **Fit diagram** includes visible drawings. Intentional containing frames stay intact; locked marks and existing reader positions are not silently repaired.
- Turn a board into up to 30 pages. Flip through them with the arrows or Page Up/Down, or open the page list. Duplicate a page to try a variation in one undoable step. Hide pages from viewers and share them by individual link. Copies of hidden pages stay hidden and get fresh links.
- Share a board with **anyone who has the link**, even without an account: they explore each page's live canvas, play the process and read the concepts. Chat can put an answer on a new page, MCP agents work on any page, and exports can cover every page. Public boards are also listed for every account on the server.
- Save locally with SQLite, organize canvases in nested private collections with breadcrumbs, path search and safe moves (for example Education → Artificial Intelligence → Topic 1), move several boards at once, or let MCP agents file them. Keep undo history, revisions and recovery; invite named accounts on the same server to edit.
- [Compare interrupted edits](docs/USER-GUIDE.md#review-unsaved-changes) with the saved board before resuming. Keep a separate private copy when another editor has changed the board.
- Star your own, invited or public boards in **Manage boards**. [Favorite boards](docs/USER-GUIDE.md#favorite-boards) follow your account and open directly from Home.
- Import text or existing diagrams; export editable JSON, images or Markdown.
- Share every board in a collection at once; export/import linked collection bundles, download one read-only HTML file, or print a walkthrough to PDF.
- Plan API token costs in Settings with dated pricing presets or custom rates, explicit token assumptions and a cumulative cost chart. Assumptions follow your account; projections make no model calls.
- Choose the interface's look in **Settings → Appearance**: light, dark or follow the system, a background palette (Sage, Neutral, Warm, Cool or Dusk), a preset or any custom accent colour (adjusted for light and dark so text stays readable, with the button gradient following it) and fonts. The look follows your account to other browsers.
- Let your own agents work on canvases through [MCP](apps/mcp/README.md).

## Run Opsis

**Linux desktop:** download the desktop tarball from [Releases](https://github.com/Pyp-3/Opsis/releases), extract it, and run `opsis`. GTK 3 and WebKitGTK 4.1 are required. See the [desktop guide](docs/DESKTOP.md) for builds and Hyprland setup. **Windows desktop:** run the `windows-x64-setup.exe` from the same release (per-user, no admin rights; it offers one-click updates), or use the portable `windows-x64.zip`. It uses the WebView2 runtime included with Windows 11. **macOS:** Intel and Apple Silicon app bundles for macOS 15+ pass native CI checks; packages are ad-hoc signed, without Developer ID signing or notarization. See the [macOS guide](docs/DESKTOP.md#macos).

**Browser development:** install Node.js 20.19+, pnpm 10.34.5, Rust via rustup and a native compiler, then:

```sh
git clone https://github.com/Pyp-3/Opsis.git
cd Opsis
./opsis dev
```

Open **http://localhost:3000**. For native Windows and troubleshooting, see [Getting started](docs/GETTING-STARTED.md).

Your boards stay on your machine. Agent generation sends your prompt and supplied context through the selected provider and may consume its quota. The development server stays on loopback. To open your own Opsis from anywhere, run it as a [personal server](docs/SERVER.md) behind an HTTPS proxy such as Nginx, with accounts you create; the desktop app can [connect to it](docs/DESKTOP.md#connect-to-a-personal-server) as well as browsers. Path hosting (such as `/opsis/`) and an opt-in CI-gated, frozen-dependency VPS updater are documented there.

Personal servers can restrict operator-created guest accounts to a read-only public-board gallery, without agent usage or editing. Open guest views refresh saved changes automatically, keep unchanged playback running, and stop narration when content changes or access is revoked. Normal member accounts share the server's configured CLI logins and API keys.

[User guide](docs/USER-GUIDE.md) · [Agent settings](docs/AGENT-CONFIGURATION.md) · [Contributing](CONTRIBUTING.md) · [Release notes and packaging](docs/RELEASES.md)

Development happens on `development`; only manually promoted batches reach protected
`main` and release packaging. CI uses fingerprinted native caches, parallel macOS
native checks and isolated browser shards without dropping platform coverage.
See [the development and release policy](docs/DEVELOPMENT.md).
