# Provider connections

Model choices, profiles, fallbacks and usage history belong to each Opsis account.
API credentials belong to the **server instance**, shared by every account using
that instance. Generation uses the explicit model you select; Opsis never silently
switches models or retries authentication failures. Invalid JSON gets at most one
repair on the same model.

## Instance API keys

Use Settings → API keys to save, replace or remove a Kimi, Grok or Antigravity key.
Only signed-in browser/desktop sessions can manage these settings; local MCP agent
keys cannot. In the current loopback-only application, signed-in accounts share
management of this instance setting. Responses show configured status and source,
never the saved key. Removing a key from Opsis does not revoke it at the provider.

Keys are stored outside SQLite and account/board exports in
`<database path>.provider-keys.json`. This is a local secret file, **not encrypted**.
Writes are atomic; POSIX files use mode 0600 and Windows uses the containing user
profile's ACL. Keep the database directory private to the OS account running Opsis.
Database backups do not include this file. A server restart reloads saved keys;
an in-memory test instance keeps keys only in memory.

The server environment takes precedence over saved keys:

- `OPSIS_KIMI_API_KEY`
- `OPSIS_GROK_API_KEY`
- `OPSIS_ANTIGRAVITY_API_KEY` (Google Gemini API key)

The browser sends a key only when saving it. Generation requests contain no key;
the host supplies its configured credential directly to the fixed official API.
Redirects are refused and provider error bodies are not exposed or logged.

| Connection      | Protocol                          | Limits and output                                                                              |
| --------------- | --------------------------------- | ---------------------------------------------------------------------------------------------- |
| Kimi API        | Moonshot Chat Completions         | Explicit model/effort, JSON mode, output-token cap, no tools                                   |
| Grok API        | xAI Responses                     | Explicit model, output-token cap, no tools, `store: false`                                     |
| Antigravity API | Gemini Interactions managed agent | Explicit underlying model, no tools or remote environment, background polling and cancellation |

Antigravity's preview API does not support structured-output enforcement or an
output-token cap. Opsis validates its JSON through the same review/repair workflow.
Background interactions require provider-side storage; provider retention and
billing rules apply. Cancellation requests are best-effort if the network fails.
All APIs accept images and extracted PDF text; scanned PDFs require extraction
before use. Only reported usage is counted; absent values remain unavailable and
are never invented as zero. API costs are not inferred from missing provider data.

Requests have a bounded deadline based on reasoning effort: three minutes for low,
four for medium, six for high, and ten for xhigh or max. Full-access requests also
have ten minutes. A configurable character limit applies separately. The
instance permits at most two API completions at a time. No paid requests are made
by Check configuration: it verifies configuration, not key validity or quota.

## Installed command-line tools

Choose CLI under the provider's connection setting. Install and authenticate the
official CLI separately on the machine running Opsis. You may set an absolute
executable path, use PATH discovery or configure `OPSIS_<PROVIDER>_BIN`.
Antigravity's command is `agy`, with override `OPSIS_ANTIGRAVITY_BIN`.
Shell scripts are never executed as launchers; existing Claude/Codex npm wrappers
resolve their known package entry point.

| CLI         | Accepted versions                           | Integration                                                                                                       |
| ----------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Claude Code | 2.1.x                                       | Existing isolated headless integration; chat threads resume a saved session                                       |
| Codex       | 0.156.x, 0.157.x, 0.159.x, 0.162.x, 0.180.x | Read-only by default, ephemeral except for chat threads' resumed sessions                                         |
| Kimi Code   | 1.52.x                                      | Print mode, custom agent with no tools, explicit empty MCP configuration, one step and no provider retries        |
| Grok Build  | 1.0.46                                      | Headless plain JSON answer, empty tools, no subagents/memory/search, one turn                                     |
| Antigravity | 1.3.0                                       | Streaming JSON input/result envelopes, isolated settings/home, deny rules for file, shell, web and MCP operations |

Opsis looks for the `codex` executable. Its version banner can say `codex-cli`.
If the Codex version check recognizes an unsupported numeric version, Opsis shows
the detected version and accepted series. Before adding a series, verify the command
flags, restricted execution, output schema, attachments, fresh and resumed sessions,
stream events, usage and no-call limit reporting against that release. Use sanitized
fixtures and fake runners on both hosts, including cancellation and failure cases.
Any live provider test requires separate authorization.

The accepted series apply to the executable on the host running Opsis. A newer
CLI may work independently and still fail this check before a model request.
The model picker and subscription limits describe the connected account and
cannot override the version check. Opsis records Codex cache writes when the
[completed turn](https://github.com/openai/codex/blob/rust-v0.162.0/codex-rs/exec/src/exec_events.rs#L61-L72)
reports them. Missing and invalid counts stay unknown.

Kimi 1.52 loads installed plugins even for an empty custom tool list. Opsis therefore
refuses generation when `~/.kimi/plugins` contains entries. Grok runs only with
its default configuration: custom configuration, extensions or unrecognized state
entries in `~/.grok` cause a refusal. Authentication, sessions, logs, downloads,
binary and cache directories are allowed. Compatibility scans for Claude/Cursor
extensions are disabled. Opsis never removes or changes these user files.

Chat threads resume a saved CLI session with Claude Code (`--session-id`, then
`--resume`) and Codex (`exec resume`, with the same read-only sandbox through
configuration). Each thread runs in its own directory under the system temporary
folder (`opsis-sessions/<account>/<thread>`), which the CLI uses to find its session;
uploads and the schema still go in a disposable folder inside it. The server derives
that directory from the signed-in account, never from browser input. Tools, sandboxing
and permission settings are unchanged. Opsis records which session to resume, its turn
count and every session the thread has used (up to 128, with the day each started);
the CLI keeps the transcripts in its own store. A session is replaced after 16 turns.
Deleting a thread, or the board holding it, removes those sessions on both hosts:
Claude's `projects/*/<id>.jsonl` with its same-named `projects`, `file-history` and
`session-env` folders and `todos/<id>-*` files (under `CLAUDE_CONFIG_DIR` or
`~/.claude`), and Codex's `sessions/YYYY/MM/DD/rollout-*-<id>.jsonl` near the recorded
day (under `CODEX_HOME` or `~/.codex`), then the thread's directory. Only files named
by a recorded session id are removed. The CLIs' own indexes and prompt histories
(such as Codex's state database) are not edited, and a CLI home set only in an agent's
custom environment is not searched. A resumed turn sends a short continuation instruction rather than the
full instructions again. Requests without a thread (and every other CLI) remain
ephemeral. Grok's CLI receives the whole request as one argument bounded at 30,000
characters, so long chat requests on large boards may need its API connection.

**Full access and fast mode (Claude and Codex).** Restricted is the default and is the
integration described above. With **Full access** in Model settings, Claude Code runs with
`--dangerously-skip-permissions` instead of `--safe-mode --restricted --tools ""
--disable-slash-commands --strict-mcp-config --permission-prompts none`, so it loads the user's
settings, CLAUDE.md, skills, plugins and MCP servers; Codex runs with
`--dangerously-bypass-approvals-and-sandbox` and its own configuration and rules, instead of
`--ask-for-approval never --sandbox read-only --ignore-user-config --ignore-rules`.
Restricted runs also set `approval_policy="never"` directly on `exec` and `exec resume`
because Codex 0.180.0 ignores the top-level approval flag there. The answer is
still the structured JSON, validated and reviewed as usual, and the instructions tell the agent
not to edit boards through MCP during the turn. Requests may then run for ten minutes rather
than three. **Fast mode** adds `--settings '{"fastMode":true}'` (Claude) or
`--config service_tier="fast"` (Codex); whether the account has fast mode, and its price, is the
provider's. A personal server refuses full access unless `OPSIS_AGENT_FULL_ACCESS=1`
([server guide](SERVER.md)). **Compact** in the chat starts the thread's next turn in a new
session; earlier sessions stay listed, so deleting the thread still removes them.

Antigravity uses the OS keyring login with a disposable home/configuration rather
than importing user permissions or extensions. If your installation cannot access
its login this way, use the API connection. Choose a model slug reported by
`agy models`, such as `gemini-3.8-flash-medium`; API model IDs and CLI slugs differ.
Kimi uses model names from its local configuration; Grok lists them with `grok models`.

The new CLI adapters accept text and extracted PDF text. Binary images are rejected
before launching them; use their API connection for images. Grok's official
headless prompt is an argv value, so Opsis caps the escaped prompt plus schema at
30,000 characters, below Windows' 32,767-character command line. It can appear in OS process inspection;
Opsis never logs it. Use the API for larger boards. CLI runs have bounded output,
cancellation and disposable working directories. Their internal billing and
provider retry behavior still belong to the installed tool.

Compatibility is covered with fake runners and official protocol examples, not
paid account entitlement tests. Live-provider smoke tests require explicit user
authorization.

Codex's response schema is adapted to OpenAI's Structured Outputs subset before
either host stages `--output-schema`. Coordinate pairs use homogeneous arrays of
exactly two numbers; optional fields are required and nullable on the wire, with
null restored to omission before answer validation. The original contracts still
enforce string lengths, drawing shape rules and all board/process limits. This
avoids `invalid_json_schema` errors from draft-7 tuple schemas without changing
saved documents or retrying failed provider requests. Codex's drawing schemas also
encode shape-specific point counts: two for a line, arrow or dimension, three for
an arc, and at least three for a polygon. These constraints reach both hosts'
Codex schemas, including focus updates, sketch edits and extra pages. Other CLI
schemas stay compact for their bounded prompt/argument interfaces.

The browser host's total request deadline includes any invalid-output repair.
Deadline cancellation is preserved as a timeout, including when a provider reports
only a generic abort, so a slow generation is reported as taking too long rather
than as a CLI login/usage failure. Restricted/full-access limits remain three/ten
minutes; late answers are not accepted and failures are not automatically retried.

## Model discovery

Open **Chat → Model settings** or **Settings → Agents and models**. Opsis asks the
selected connection for its current models, supported effort levels and plan when
available. Choose **Refresh models** to check again. A model appearing in the list
does not guarantee access for a particular request. Opsis keeps the model ID you
chose even if a later report omits it. A missing ID remains editable under
**Custom model ID**. Only your explicit choice is saved to your account.

| Connection  | Source of choices and limits                                                                                                                                                                                                                                    |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code | [Initialization metadata](https://code.claude.com/docs/en/agent-sdk/typescript#sdkcontrolinitializeresponse) for the model list, efforts and subscription. The local usage report supplies session and weekly limits.                                           |
| Codex CLI   | [App server](https://developers.openai.com/codex/app-server/) methods `model/list`, `account/read` and `account/rateLimits/read` for visible models, efforts, plan and usage windows.                                                                           |
| Kimi        | [API models](https://platform.kimi.ai/docs/api/list-models) with context size when supplied. The [CLI](https://moonshotai.github.io/kimi-cli/en/reference/kimi-command.html) uses the fallback picker because Opsis has no verified noninteractive list for it. |
| Grok        | [Language models](https://docs.grok.com/developers/rest-api-reference/inference/models) on the API or recognizable slugs from [`grok models`](https://docs.grok.com/build/cli/reference).                                                                       |
| Antigravity | [Gemini models](https://ai.google.dev/api/models) that support content generation, with reported token limits, or recognizable slugs from [`agy models`](https://antigravity.google/docs/cli/headless/).                                                        |

Token limits describe the size of a request or response. They do not measure
remaining subscription usage. When the connection cannot supply a list, the
picker offers built-in options, saved profiles and custom IDs. A personal CLI path
also uses this fallback so the host never probes a path supplied by a member.
Task suggestions avoid models with a reported exhausted window and require an
explicit click to apply. Your connection and spending controls stay unchanged.

Signed-in members can request `POST /v1/providers/models` with only `provider`
and `connection` (`cli` or `api`). Both hosts share a one-minute cache per
connection. The visible picker checks again every five minutes. Discovery reads
metadata without a chat turn. It returns at most 250 entries and marks partial
lists. Provider keys, account identifiers, raw responses and CLI output stay on
the host. Set `OPSIS_LIMIT_CHECKS=off` to disable discovery and usage checks.

## Subscription limits (Claude and Codex CLIs)

Beside the composer, a meter shows how much of the host's Claude or Codex subscription
windows are used and when each resets, as the provider itself reports it: for example
`5h 12% · Week 41%`. Open it for each remaining percentage, the plan (where reported), when the report
was taken and **Check now**. A model with its own window (such as Claude's weekly Sonnet
window, or a Codex limit for one model) is marked in the model picker when that window is
nearly or fully used, and the meter applies only the windows that count the chosen model.
The limits belong to the host's CLI logins, so every member account on a personal server
sees and shares the same numbers; they are not account settings or board data.

Reports come from two sources, neither of which spends usage:

- **A check.** Claude Code runs its local `/usage` command in print mode
  (`claude --print --output-format json --model opsis-limit-check-no-model-call --safe-mode
--restricted --tools "" --strict-mcp-config --permission-prompts none
--no-session-persistence /usage`, with `TZ=UTC` so reset times are unambiguous). The model
  ID is deliberately unknown to the CLI: if a future version sent `/usage` to a model instead
  of answering it locally, the CLI would refuse the model before any request, and an answer
  with a model turn is not read as a report. Codex runs `codex app-server` and asks
  `account/rateLimits/read` over its JSON-RPC stdio; the process is stopped once it answers.
- **A request.** Claude's stream reports its windows as it works (`rate_limit_event`); the
  host keeps the latest report and updates only the windows it names. Codex's `exec` stream
  does not, so the composer asks for a check after each Codex request.

The host keeps the latest report per provider in memory (a restart checks again), runs at most
one check per provider at a time and per minute, and the composer asks for one when the
report is missing or over five minutes old. Checks run with the same CLI, compatible
versions and child environment as requests, in a disposable directory, and their output is
never logged or returned; failures show a short reason (not installed or unsupported, no
subscription limits reported, or a login problem). Members only: signed-out visitors, guest
accounts and MCP agent keys cannot read or start checks. `OPSIS_LIMIT_CHECKS=off` turns checks
off (the browser test suite does, so it never reads a developer's real logins).

The limits are advice. The provider still decides whether a request is accepted; Opsis never
blocks, retries or switches a request because of them. Kimi, Grok and Antigravity, and API
connections, have no limit report here. Separate from these, the per-account **provider mode**
caps in Model settings count your own requests against limits you choose.

## Official references

Checked 2026-10-06:

- [Kimi API](https://platform.kimi.ai/docs/api/chat), [Kimi CLI](https://moonshotai.github.io/kimi-cli/en/reference/kimi-command.html), [Kimi 1.52 source](https://github.com/MoonshotAI/kimi-cli/tree/1.52.0)
- [Grok API and installation](https://docs.x.ai/build/overview), [headless CLI](https://docs.x.ai/build/cli/headless-scripting), [CLI configuration](https://docs.x.ai/build/settings/reference)
- [Antigravity API](https://ai.google.dev/gemini-api/docs/antigravity-agent), [Interactions response format](https://ai.google.dev/api/interactions-api), [headless CLI](https://www.antigravity.google/docs/cli/headless/), [permissions](https://www.antigravity.google/docs/permissions/)
