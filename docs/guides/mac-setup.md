# Running it on a Mac

[한국어](mac-setup.ko.md)

You need Node 22 and pnpm. TeX Live (latexmk, xelatex, synctex) is only needed for compiling.

**Install (once per computer).** In the app folder run

```sh
zsh scripts/install.sh   # or pnpm mac:install; --yes skips the question, --no-dock, --no-agents and --no-desktop skip those steps
```

Run in a terminal, it first lists what it will do and asks `[y/N]` (`--yes` or a pipe skips the question). Messages are in Korean when the system language is Korean and in English otherwise. It does everything a working Mac needs, in order: Node 22 (found on your login shell's `PATH`, so nvm, fnm, volta, asdf and mise installs work; Homebrew's `node@22` if missing) and pnpm (Corepack, or Homebrew if that fails), `pnpm install`, the background service below, the app icon (`~/Applications/Emergence Workbench.app`, found by Spotlight and Launchpad, with a Desktop shortcut), a Dock icon, and the MCP entry point in Claude Code and Codex (`scripts/register-agents.sh`, user scope, nothing added to research repositories). Running it again skips what is done and rewrites paths if the app folder moved. At the end it opens the app; Getting started on the Account page (the account button in the rail) shows what is left (GitHub sign-in, commit name, first project). When part of the install is missing, Settings › About this app shows the same command.

**Getting your projects on a new computer.** Enter your personal repository in Settings › Backup; the app restarts by itself to clone it (when it runs as a service; otherwise restart it yourself). Each computer puts its project list in that repository when it backs up (`_settings/<computer>/projects.yaml`: name, GitHub address, folder name); projects missing on this computer show under "Projects on your other computers" in Settings › Use on several devices and as a card on Home, with Download for each or Download all. App settings are backed up per computer in `_settings/<computer>/config.yaml`, since project paths differ between computers. A project's kind, fields, progress state, rail visibility and color are kept in step between computers, though: each change is uploaded to `projects.yaml` with its time, and after a sync (backup) the app follows whichever computer changed it last. Registering a project from another computer brings those settings too (`apps/server/src/profileSync.ts`).

**Background service.** For everyday use the app runs as a macOS background service (a LaunchAgent). It starts when you log in, restarts if it stops, and does not depend on any terminal window or agent session. One server serves the built screen and the API at `http://127.0.0.1:5174`.

```sh
pnpm install
pnpm service:install    # build the screen, register and start the service (once)
pnpm service:start      # start the registered service (when install failed while registering and left it off)
pnpm service:restart    # rebuild and restart after the code changes (run it in the app folder)
pnpm service:status     # is it running, and from which folder
pnpm service:logs       # recent log (~/Library/Logs/research-workspace.log)
pnpm service:uninstall  # remove the service (research files and settings stay)
```

The update button in Settings does the same as `service:restart`: it fast-forwards to the new version on GitHub, rebuilds and restarts the service. It stops if the app folder has local commits.

Automatic updates: when running as the service, the app pulls new versions every 10 minutes and builds them into `apps/web/dist-next` (the served `dist` stays as is). It restarts only while idle: an open window has had no input for 5 minutes and nothing left to save, or no window is open and no write request came for 5 minutes. Running requests (compile, paper download, questions) postpone it. "New version · Restart" in the top bar restarts right away. When the server starts on the new commit it swaps `dist-next` in as `dist`. Local code edits on the Mac stop the pull. This applies while Settings › Sync › "Check for app updates" is on (Auto). From 2026-12-02 (public release) a newly installed app starts with that row off and only notifies: when a new version exists the rail's New version button says so, and pressing it downloads, builds and restarts. An install from before (no new-install mark `firstRun` in the settings folder) keeps Auto, and turning the row on makes a new install update itself as above.

**App folder and work folder.** The service runs the cloned repository folder (the app folder) as it is and updates itself every 10 minutes. Editing code in that same folder means one unsaved change stops the updates, and half-edited code becomes the app you use. On a Mac where you edit the code you can split the two.

- **App folder**: the git clone the service runs from. Nobody edits it. The recommended place is `~/.local/share/research-workspace/app` (a hidden path without spaces).
- **Work folder**: the development checkout where code is edited (for example `~/Github/emergence-workbench`). It is saved as `workFolder:` in this computer's `config.yaml` and edited with the pencil on the Work folder row in Settings › About this app. It is optional.

With a work folder set, the central conversation and the app terminal (a terminal opened from the central or app-fixing screens) start there, and neighboring repositories (other apps) are looked for next to it (after the app restarts). Without one, or when the folder is gone or is not a git repository, they start in the app folder and the row in Settings says why. The working copies of app-fixing conversations (`~/.config/research-workspace/agent-worktrees/`) are still made from the app folder's repository. A Mac that is not split (one folder that both runs and is edited) needs no change and behaves as before. An app installed from an installer has no work folder.

Running `pnpm service:restart` in the work folder does not build that folder: it prints the app folder the service runs from and the command to restart it there (code in the work folder reaches the app once it is merged into main). To check work in progress, use `pnpm dev` in the work folder (sample mode, :5173).

*Moving one Mac.* The app does not move itself; a person runs each line. Use it on one Mac for a few days before moving the others.

```sh
OLD=~/Github/emergence-workbench                 # where the app runs now (App folder in Settings › About this app, or zsh scripts/service.sh where)
NEW=~/.local/share/research-workspace/app        # the new app folder (no spaces in the path)

# 1. Check what is left in the old folder. Both must be empty: push what is left to a branch or discard it (your call)
git -C "$OLD" status --short
git -C "$OLD" log --oneline origin/main..HEAD

# 2. Finish app-fixing conversations in progress: merge or close their pull requests in the app and close the conversations.
#    No agent-worktrees line should remain below (those working copies belong to the old folder's repository)
git -C "$OLD" worktree list

# 3. Clone to the new path and move the file that is outside git
mkdir -p "$(dirname "$NEW")"
git clone "$(git -C "$OLD" remote get-url origin)" "$NEW"
#    Only on a Mac that uses the shared Google client file: in the settings folder it is found wherever the app folder goes (the old place, the top of the app folder, is still read)
[ -f "$OLD/google-public.json" ] && cp "$OLD/google-public.json" ~/.config/research-workspace/google-public.json

# 4. Install from the new folder: the service (plist), the app icon and the Claude Code and Codex MCP registration now point at the new path
cd "$NEW" && zsh scripts/install.sh
#    If the service step failed with "Bootstrap failed: 5: Input/output error" and the app is off, wait a few seconds and register it again
#    (the installer waits and retries first and prints this command if that still fails; zsh "$NEW/scripts/service.sh" status shows the state)
launchctl bootstrap "gui/$(id -u)" ~/Library/LaunchAgents/com.research-workspace.app.plist

# 5. Check
zsh "$NEW/scripts/service.sh" where              # prints the new path
```

Last, in the app open Settings › About this app, check that App folder is the new path, and press the pencil on the Work folder row to enter the old folder (`~/Github/emergence-workbench`). The old folder is not deleted; it becomes the work folder. If the Claude desktop app was connected, connect it again in Settings › Agents › Connections (its settings file still has the old path). If you registered other services by hand, such as the iPad code-server, check the path in their plist too. On a Mac where no code is edited, leave the work folder empty.

*Going back.* Run the installer in the old folder again and the service, icon and registration point at the old path. The new folder stays; delete it yourself if you do not need it.

```sh
cd "$OLD" && git switch main && git pull --ff-only && zsh scripts/install.sh
```

Then clear the work folder in Settings › About this app (otherwise the row says it is the app folder and the app starts in the app folder).

**Tauri window.** When Rust (`cargo`, https://rustup.rs) is installed, the installer runs `zsh scripts/make-desktop.sh` (= `pnpm desktop:build`) to make the same app as a window of its own instead of Chrome (code in `desktop/`; on the Mac it uses the Safari engine). It is only the window: the server stays the service above, so agents and sync keep running when the window is closed. The window shows "Opening…" until the server answers and sends addresses outside the server (papers, GitHub links) to the default browser. It remembers its size, position and the last page you were on, and reopens there. The menu is the standard Mac menu (Edit with copy and paste, and so on) plus Settings… (⌘,), Check for updates… (Settings › Sync), Reload (⌘R) and Home (⇧⌘H). The first build takes a few minutes. Without Rust, or with `--no-desktop`, it makes the launcher below.

*Identifier (Dec 14).* The window and launcher built from source use `io.github.emergence-project.workbench.dev` (`desktop/src-tauri/tauri.conf.json`); only the downloaded app uses `io.github.emergence-project.workbench` (`tauri.standalone.conf.json`). While they shared one identifier, having both on a Mac mixed up the Dock, Spotlight, window state and saved screen values (WebKit). Running `pnpm desktop:build` again on a Mac with a window made under the old identifier quits the running window, copies its window state (`~/Library/Application Support/<identifier>`) and saved screen values (`~/Library/WebKit/<identifier>`) to the new identifier's folders once, and reopens it. It skips the copy when the new folders exist and leaves the old ones, which the dmg app uses. The release gate checks that the downloaded app carries the public identifier, and `release-gate.test.mjs` checks that the two differ and that no script spells out the public one outside the config files.

**App with its own server (first step toward a downloadable app).** `zsh scripts/make-desktop.sh --standalone` uses `scripts/bundle-app.mjs` to put Node 22, the server, the screens and the MCP entry into one folder (`desktop/standalone/`) inside the app. Without Homebrew or pnpm, opening the app starts that server and quitting it (⌘Q) stops it. If this Mac has the service registered, or a server already answers, the app uses that instead. The bundled server writes to `~/Library/Logs/io.github.emergence-project.workbench/server.log`. It is not a git checkout, so it does not update itself (the bundled commit is in `build.json`), and agents use the `claude` installed on this Mac (the Claude Code binary is not bundled). The app is about 130 MB plus the bundled git (the script prints its size); the script leaves it where it was built instead of ~/Applications. The downloadable dmg is built by CI (`.github/workflows/desktop.yml`) and goes into a release after it passes the release gate; until it is signed and notarized, the first opening needs Open Anyway ([install-mac.md](install-mac.md), [release-contract.md](../../.agents/reference/release-contract.md)); `node scripts/ci/release-gate.mjs --app "<built app>" --launch` runs the same gate on a local build.

**Opening it.** The installer runs `zsh scripts/make-app.sh`, which makes the launcher `~/Applications/Emergence Workbench.app` with a shortcut on the Desktop (icon source: `scripts/app-icon.svg`) and replaces the launcher of the old name (`연구 작업대.app`), pointing Desktop shortcuts to the new one. It opens the app in a window without an address bar.

**A Dock icon of its own.** In the Chrome window that shows the app, choose ⋮ › Cast, save and share › **Install page as app** (install details: `apps/web/public/manifest.webmanifest`). The app then opens in its own window with its own Dock icon; right-click it in the Dock › Options › Keep in Dock (the installer pins this one when it already exists, otherwise the launcher). The launcher opens the installed app when there is one. In Safari (macOS 14 or later), File › Add to Dock does the same.

**iPad access to code (optional).** `scripts/remote/ipad-code-server.sh` serves this Mac's code-server (VS Code in the browser) on the Tailscale address only, with password login on. Run it as a LaunchAgent; the password lives in the code-server config file. It waits for Tailscale to come up. Tests: `pnpm test:scripts`.

**Settings.** The slider icon at the bottom of the rail. Theme, text size, density, accent color, editor font and screen language are saved under `ui:` in the app config (`~/.config/research-workspace/config.yaml`). The same file holds the registered projects and tags, the shared library (`library`) and the folders the Knowledge page reads: an Obsidian vault (`study`) and a Topic Review folder (`reviews`). Only folders listed there are read. The ⓘ above it is the About page, and the speech bubble collects feedback.

**Project sources and STATUS.md.** List `sources:` in a project's `workbench/research.yaml` (canonical folder `canon`, task list `tasks`, `bib`, materials folder `materials`, review documents `reviews`, manuscript `manuscript`) and the app reads them. With `agent-status: true` the app rewrites `workbench/STATUS.md`, a summary for agents to read first, whenever something changes (generated, not tracked by git).

**Feedback mode.** Turn on the speech bubble at the right of the top bar and click any part of the screen to leave a comment on it. Comments go to `feedback/<date>.md` with the part name (each element's `data-ui`), so a coding agent knows exactly which part you meant. `feedback/` lives in your personal repository (`personalRepo:` in the config) or, without one, only on this computer. To tell other people, open an issue on the public repository ([maintaining.md](../../.agents/reference/maintaining.md)). The feedback window has no button for sending a single comment as an issue; on the Feedback page, "Send as GitHub issue" sends several picked items as one issue draft (10/22).

**Development.** `pnpm dev` runs the server on 8130 and the screen on 5173; `pnpm test` runs the tests. `pnpm start` builds and runs on 5174 without the service (it stops when you close the terminal).

`pnpm dev` is sample mode (`RW_SANDBOX=1`). Its ports differ from the service, so both can run at once. It uses `.sandbox/config` as settings and copies the sample project (`fixtures/sample-research`) into `.sandbox/`; your real `~/.config/research-workspace` and research repositories are never touched. On start the server compares a content stamp of `fixtures/` and `templates/shared-library` with `.sandbox/.fixture-stamp`; when they differ it copies the sample folders (sample projects, library, feedback …) again. `.sandbox/config` (settings) is kept, but feedback and edits made in sample mode are reset then. `pnpm shots` does not use this folder; it builds a fresh `.sandbox-shots/` on every run. `pnpm dev:en` uses the English sample. The Claude Code preview setup is `.claude/launch.json`.
