# Spec 136, change 3: write tools, copies and Python caches (2026-12-25)

**Project conversations now edit code and data with the write tools, inside the isolation only.** This note records the choices and what was measured. The feature text is in About (`docs/about/agents/agent-conversations.md`, `docs/about/promises/command-sandbox.md`).

## What came from the old pull request 1329

Moved, and changed to fit today's code:

- The verdict for the write tools. It now uses `writePlace` (the real place after links, letter case and `.git`), refuses hard links and the read-only places of the spec 138 wall, and opens only when the isolation really started.
- The runner gives the write tools only to those conversations.
- One line in the research brief.
- Python caches in an app folder. They now live inside the per-work-folder cache folder that already exists, so the isolation opens no new folder.
- The "when blocked" idea, as one line that is added to a failed command (certificate check).

Not moved:

- One cache folder shared by all projects, and a sandbox `cacheDir` setting. Main already has a folder per work folder, and a shared one lets one project change another project's downloads.
- `XDG_CACHE_HOME`, the user package folder, Julia, Hugging Face and Torch variables. The wall opens the existing places for reading; moving them hides what is already installed.
- Write tools for conversations outside the isolation (Codex that could not be isolated, Gemini). The spec says not to open them.
- The `project_check` tool and its report file, the sandbox brief rewording, and the block on note file names anywhere in the folder.
- Showing research file edits as edit items in the conversation: the web list would show an edit review link that leads nowhere.

## Certificate failure: cause

Measured in a Seatbelt sandbox on macOS with the network open:

| Command | Result |
|---|---|
| pip 26 `install` | fails, `SSLCertVerificationError('OSStatus -26276')` |
| pip 26 with `--use-deprecated=legacy-certs` | works |
| pip 26 with `PIP_CERT` set to a bundle | fails the same way |
| `uv pip install` | works |
| Python `ssl` default context, `curl` | works |

pip 24.2 and later check certificates with truststore, which asks the macOS trust service. The sandbox does not open that service. The SDK has a switch that opens it (`enableWeakerNetworkIsolation`), documented as reducing security, so it stays off. Certificate checking stays on in every path.

`PIP_USE_DEPRECATED=legacy-certs` as an environment variable was rejected: pip 21.2 (the Python 3.9 that ships with the Mac) stops with "invalid choice" when it sees the value. So the app adds one line to the failed command's result instead (`envBlocked.ts`).

## Checks

- `scripts/trial/env-wall.mjs` through `pnpm agent:contained`: the cache folders are writable, a virtual environment is created in the work folder, home and the home cache places are refused, and the cache folder cannot be moved. With `RW_TRIAL_NET=1` it also installs one small package and checks that the cache is used and nothing appears in home. All lines matched; 0 processes left.
- That trial uses the app's own Seatbelt profile, which does not block the trust service. The certificate failure appears only in the sandbox of Claude Code. The run in the real Claude Code sandbox is in the next section.
- Verdicts of main and this change were compared for 5,340 tool calls. Central, app-development and debate conversations: 0 differences. Knowledge library and conversations outside the isolation: the verdict is the same (deny); a read-only conversation now gets the read-only message. Briefs: 56 compared, 1 differs (the isolated writing project conversation, one line).

## Run in the real Claude Code sandbox (after the review)

Run from a shell tool of Claude Code on macOS, inside its Seatbelt sandbox with the filtering network proxy. The virtual environments and both caches were under `$TMPDIR`, with `PIP_CACHE_DIR` and `UV_CACHE_DIR` set as the app sets them. Python 3.15.3 from Homebrew, pip 26.3, uv 0.13.9. The package was `six`.

| Step | Result |
|---|---|
| `python3 -m venv` under `$TMPDIR` | works |
| `pip install six` | fails in 2 s: `There was a problem confirming the ssl certificate: ('OSStatus -26276',)`, then `No matching distribution found` |
| `PIP_CERT=<pip's certifi bundle>` | fails the same way |
| `SSL_CERT_FILE=<same bundle>` | fails the same way |
| Python `urllib` to the same index | works (status 200) |
| `pip install --use-deprecated=legacy-certs six` | works; `import six` works; 6 files in `PIP_CACHE_DIR` |
| `PIP_USE_DEPRECATED=legacy-certs pip install six` (pip 26.3) | works |
| the same variable with pip 24.0 | pip stops: `option use-deprecated: invalid choice: 'legacy-certs'` |
| `pip.conf` in the virtual environment with `use-deprecated = legacy-certs` | works |
| `uv venv` and `uv pip install six` | works; 17 files in `UV_CACHE_DIR` |

Not run: Apple's Python 3.9 (`/usr/bin/python3` could not start in this sandbox: `xcrun` could not write its cache file), Codex's own sandbox, and a conversation opened by the app itself.

What follows from it:

- No setting makes plain `pip install` work for every pip. A certificate bundle does not help: pip still asks the trust service. The environment variable works for pip 24.2 and later but stops older pips at every command, so it is not set.
- So the conversation is told before it starts. On macOS, an isolated Claude conversation that writes, in a project that uses Python, gets one line in its brief (`PIP_CERT_BRIEF` in `researchBrief.ts`): add `--use-deprecated=legacy-certs`, or use uv, and never turn the check off. "Uses Python" means a `.py` file, a notebook or a package list in a shallow folder, or Python named in the opening message (`agentCache.ts`). It is given like the Lake paragraph, only where it is needed: the brief of a project without Python stays at 4,999 of 5,000 characters, and with the line it is 125 characters longer.
- The line added to a failed command stays, and now also covers a pip install whose output was cut down to its last lines (`from versions: none`).

## Fixes after the review

- **The verdict reads the sandbox's own list.** The runner hands the verdict `filesystem.denyWrite` of the sandbox it really applied (`sandboxFor`), with or without a wall. Before, the verdict read the wall's list only, so in a conversation without a wall it did not know the places the sandbox itself keeps read-only (the hooks folder git uses). Patterns in the list are read too. A conversation that did not get the list gets no write tools. The Claude Code sandbox also protects some names by itself (`.mcp.json`, `.vscode/`, and the like) that are not in the app's list. The SDK does not export them, so the names were copied from SDK 0.3.291 into `configPlace`, with all of `.claude/` and `.agents/skills/` added. Check them when the SDK is updated.
- **Copies.** A copy is skipped only when the file equals the last commit (text that was only staged gets a copy). Restoring never removes the copy it restores, and the list hides copies past 30 days. The record file is read with the contract schema.
- **`MPLCONFIGDIR` is no longer set.** It moves matplotlib's settings folder with the cache, so the `matplotlibrc` and styles in home were not read.
- **Code files are claimed but not listed as changed**, so the conversation does not show an edit review link for files that edit review does not hold.

## Left open

- No button on a screen restores a copy yet; the API does.
- An isolated Codex conversation edits with its own tool inside its own sandbox, as before. Those edits get no copy.
- Each overwrite of a file that is not in git keeps one more copy for 30 days. There is no size limit.
- A conversation limited to one topic or note can still edit code anywhere in the project folder.
