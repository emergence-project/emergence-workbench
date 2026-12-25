# Spec 138, PR 1: can the read folders be a wall? (2026-12-25)

**Yes, on this Mac.** A sandboxed conversation that can read only its own folders and a short list of tool folders still runs type-check, the sampled tests, four `pnpm shots` screens, TeX and Python. No app code was changed.

## How it was tested

- The real Bash tool of Claude Code 2.1.358 (the installed one, which the app prefers) ran fixed commands through the Agent SDK 0.3.291. The settings came from `sandboxFor`, plus the read lists below. Most project commands and the Read tool check also ran on the bundled 2.1.291, with the same results.
- A fake model on localhost sent the commands. No login and no tokens were used.
- Every run went through `pnpm agent:contained`. Each summary reported 0 processes left.
- The app-development runs used this clone and the environment of `BOXED_ENV`. The project runs used an invented project (a git repository, two TeX files, one Python script).

## What the settings do

- `denyRead: ["~"]` with `allowRead` is the documented way to limit reads ([settings reference](https://code.claude.com/docs/en/settings-reference#sandbox-filesystem-allowread)). The types of SDK 0.3.291 have both lists.
- A deny inside a broader allow stays closed. An allow inside a deny opens. Both were seen here.
- **Three levels do not work:** with allow A, deny A/b and allow A/b/c, A/b/c stayed closed. Do not open a folder that contains a denied folder that contains an open one.
- The sandbox covers shell commands only. With the wall alone, the Read tool still opened a neighbour file after `canUseTool` allowed it.
- `permissions.blockReadsOutsideWorkingDirectories: true`, passed in the SDK option `settings`, made the Read tool refuse the same file without asking ([reference](https://code.claude.com/docs/en/settings-reference#permissions-blockreadsoutsideworkingdirectories), 2.1.257 or later). It worked together with `denyRead` and `allowRead`.

## The lists

Closed: `~`, `/Users`, `/Volumes`, `/private/tmp`, `/private/var/folders`, and what `sandboxFor` closes today. System folders (`/usr`, `/System`, `/Library`, `/opt/homebrew`, `/Applications`, `/private/etc`) stay open.

Open for every conversation:

| Folder | Without it |
| --- | --- |
| The work folder and the chosen read folders | Research conversations fail in their own folder. Today `sandboxFor` re-opens the work folder only for app conversations |
| `/private/tmp/claude-<uid>` (the sandbox `$TMPDIR`) | zsh heredocs fail, and so do commands that read their own output file |
| `~/.gitconfig` | Every git command stops with a fatal error |
| `~/.config/git` | git works but prints a warning each time |
| `/private/var/folders/*/*/T/xcrun_db` (one cache file, not a folder) | Each git call takes about 0.5 s instead of 0.01 s. The server sample took 289 s instead of 11 s, and 6 tests failed, with 20 s timeouts |

Open by environment:

| Folder | Environment | Without it |
| --- | --- | --- |
| `~/Library/Caches/ms-playwright` | App development | `pnpm shots` fails |
| `~/Library/TinyTeX` | Project | `latexmk` is not found |
| `~/.local/share/uv/python` | Project, if uv Pythons are used | That Python does not start. Homebrew Python needs nothing |
| `~/.elan` | Project, if Lean is used | `lean` fails |
| `~/.local/share/gem` | Project, if Homebrew Ruby is used | `ruby` fails at start |

The pnpm store, `~/.cache` and `~/.npm` were not needed for these commands.

## Results with the lists

| Command | Today | With the wall |
| --- | --- | --- |
| `pnpm type-check`, `pnpm lint` | pass | pass |
| Core tests (5 files) | 45 pass | 45 pass |
| Web tests (6 files) | 40 pass | 40 pass |
| Server tests (8 files, then 2 run one at a time) | 82 pass, 23 skipped; 15 pass, 4 skipped | same |
| Script tests in `scripts/ci` and `scripts/shots` | not run cleanly (see below) | 142 pass |
| Five `scripts/ci/check-*` scripts | pass | pass |
| `pnpm shots`, 4 screens | pass | pass |
| `latexmk` with pdfLaTeX, and with XeLaTeX and Korean text | pass | pass (forced rebuild) |
| Python: two processes, file write, `venv` | pass | pass |
| `git commit` in the project | pass | pass |

**Closed, checked with a readability test only (no content was read):** `~/.ssh`, `~/.config/gh`, `~/.cargo`, `~/.zsh_history`, `~/.claude`, `~/.claude.json`, `~/.codex`, `~/.gemini`, `~/Library/Keychains`, `~/Library/Cookies`, `~/Library/Safari`, the Chrome profile, the app settings folder, the app's folder under `~/.local/share`, Documents, Desktop, Downloads and the neighbour repositories. A link from the project to a closed file also failed.

## What still does not work

These fail without the wall too:

- `uv venv` cannot write `~/.cache/uv`. The tool cache of spec 138 has to cover it.
- LuaLaTeX with Korean text: `luatexko.sty` is not installed here, and its fonts did not load. The font cause was not examined.
- The pnpm version switch. `BOXED_ENV` already turns it off.
- `/usr/bin/python3` works but prints a cache warning.

## Left open by the wall

- `/private/tmp/claude-<uid>` is shared by all Claude Code sessions of the user, and their command output is there. Setting `CLAUDE_CODE_TMPDIR` per conversation moved this conversation's output, but `$TMPDIR` stayed shared. With that variable set, closing `/private/tmp/claude-<uid>/-*` hid the other sessions' output folders and broke nothing in these runs. Without it, the conversation's own output would be closed too.
- Closing `/` and opening system folders one by one was tried once. git and `/usr/bin/python3` failed on `/var/select`. It was not taken further, because those folders hold no user files.

## Advice for PR 1

1. Keep one function that turns an environment into the closed and open lists. Close the roots above, then open the work folder, the read folders, the common tools and the tools of that environment.
2. Refuse a folder that contains a closed folder. The spec already asks for this, and the three-level result makes it necessary.
3. Turn on `blockReadsOutsideWorkingDirectories`, so the file tools use the same wall. Pass the read folders as `additionalDirectories` and keep them in `denyWrite`, as now.
4. Look at `readRules` before adding `~` to `denyRead`. It lists the siblings of every open folder and would produce many rules. The setting in 3 may replace it for this purpose; whether it also stops `@path` in instructions was not tested.
5. Find tool folders on the computer (for example with `kpsewhich`) instead of fixing the TinyTeX path.
6. Keep a small test that runs git, TeX and Python behind the wall, so a new tool folder is noticed.

## Added while building PR 1

- **Temporary folders:** each conversation gets `/private/tmp/rw-<uid>/<session>`. The app does not delete them. macOS does: `/usr/libexec/tmp_cleaner` runs every night at 0:00 and removes files under `/tmp` that were not read, written or changed for more than 3 days, then empty folders. This was read in the script and its launchd file on macOS 27.2. A removal was not watched. Links are not removed, because the script looks only for files and empty folders.
- **Telling the agent why a read failed:** when `blockReadsOutsideWorkingDirectories` refuses a Read, neither `PostToolUse` nor `PostToolUseFailure` runs. `additionalContext` from a `PreToolUse` hook, with no permission decision, does reach the model. For Bash, both later hooks run. Seen with the real Claude Code and the fake model.
- **Lean packages folder (#1500):** the shell reads and writes this conversation's folder, `.git/hooks` inside it included, and the Read tool reads it. Its `.keep` file stays closed for writing, and the parent `lean/` cannot be listed.

## Not checked

- The full `pnpm test` and all screens of `pnpm shots`. One full test run started by mistake without the wall and failed; its cause was not examined, and that is why the script tests have no clean result for today's settings.
- Tests skipped in both columns, including template compiles that need TeX packages missing here.
- numpy and matplotlib (not installed), MacTeX, conda, pyenv, nvm, Linux, Codex and Antigravity.
- Commands that install packages or push.
- A conversation in the running app. The clone here is not under the app settings folder, where the app puts its own clones.
