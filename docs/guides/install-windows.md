# Installing on Windows

There is an installer for Windows 10 and 11 (64-bit). It carries the server, the screens, Node and git, so nothing else needs to be installed.

## Install

1. Download [`EmergenceWorkbench_x64-setup.exe`](https://github.com/emergence-project/emergence-workbench/releases/latest/download/EmergenceWorkbench_x64-setup.exe) (the latest release; from v0.3.1). On the [releases page](https://github.com/emergence-project/emergence-workbench/releases/latest) it is the `.exe` under **Assets**; the two **Source code** files are not needed.
2. Open it. The installer is not signed, so Windows shows **"Windows protected your PC"**. Click **More info**, then **Run anyway**.
3. It installs for your account only and does not ask for administrator rights. **Emergence Workbench** then appears in the Start menu and on the desktop.

The first window is an empty workbench. Use **+ Register project** › **Start new** on Home to start a project, or sign in to GitHub under Getting started on the Account page (the account button in the rail) to bring in an existing repository.

## Good to know

- **What runs:** opening the window starts the app's own server on `127.0.0.1` with a new port and a one-time key each time; closing the window stops it. Nothing outside this computer can reach that address, and other user accounts or programs on the same computer cannot use it without the key (so a shared lab PC does not show one person's notes in another person's window). What the app sends out is listed in [PRIVACY.md](../../PRIVACY.md).
- **Settings and logs:** `C:\Users\<name>\.config\research-workspace\`. Server log: `%LOCALAPPDATA%\io.github.emergence-project.workbench\logs\server.log`.
- **The same state on several computers:** sign in with GitHub on the Account page, and **Account sync** pushes this computer's projects, shared library and paper PDFs to private repositories in your account every 2 minutes (one per project, plus `emergence-workbench-library`, `-papers`, and `-home` for settings and the project list). Sign in with the same account on another computer and it downloads and registers all those projects; after that each side pulls the other's edits by itself. Files over 95 MB are refused by GitHub and stay on the computer they are on. On a shared computer, sign out when you are done (the key is deleted).
- **git:** the app carries a small git (MinGit). If Git for Windows is installed, that one is used.
- **Agents:** the in-app agent uses Claude Code installed on this computer with Anthropic's Windows installer (`claude.exe` in `%USERPROFILE%\.local\bin`; the npm `claude.cmd` cannot be started by the app). Codex and Gemini installed with npm (`%APPDATA%\npm`) work too. Without any of them only the agent features are off.
- **Manuscript PDFs:** need TeX (MiKTeX or TeX Live). The manuscript templates name Mac fonts, so you may need to change fonts on Windows.
- **Updates:** the app does not update itself yet. Download the new release's installer and run it; it replaces the app and keeps settings and projects.
- **Uninstall:** Settings › Apps › Installed apps › Emergence Workbench. The settings folder and your project folders stay.

## Building (maintainer)

GitHub Actions builds the installer on a Windows machine (`.github/workflows/desktop.yml`).

- Try it: Actions › Desktop › Run workflow. Artifacts `windows-installer` (the installer and its release-gate result) and `windows-shots` (screens taken on Windows). The same run also builds the Mac dmgs (`mac-arm64`, `mac-x64`).
- Release: on the Actions page open **Desktop › Run workflow**, turn on the release switch and run it (leave the version empty for the next patch number). The run builds the installer, installs it on the runner and runs the release gate on the installed copy ([release-contract.md](../../.agents/reference/release-contract.md)), then creates the tag and release on that commit and attaches what passed. Agents in the cloud cannot push tags but can start this run. Pushing a tag starting with `v` yourself does the same.
- Signing: not signed yet. Removing the "protected your PC" prompt needs a code-signing certificate (e.g. Microsoft Trusted Signing, about $10 a month). Update this section when signing is added.
