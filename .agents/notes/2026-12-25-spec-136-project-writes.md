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
- That trial uses the app's own Seatbelt profile, which does not block the trust service. The certificate failure appears only in the sandbox of Claude Code. The real Claude Code sandbox was not run with the new environment.
- Verdicts of main and this change were compared for 5,340 tool calls. Central, app-development and debate conversations: 0 differences. Knowledge library and conversations outside the isolation: the verdict is the same (deny); a read-only conversation now gets the read-only message. Briefs: 56 compared, 1 differs (the isolated writing project conversation, one line).

## Left open

- No button on a screen restores a copy yet; the API does.
- An isolated Codex conversation edits with its own tool inside its own sandbox, as before. Those edits get no copy.
- Each overwrite of a file that is not in git keeps one more copy for 30 days. There is no size limit.
- A conversation limited to one topic or note can still edit code anywhere in the project folder.
