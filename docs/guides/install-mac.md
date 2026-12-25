# Installing on a Mac

[한국어](install-mac.ko.md)

There is a dmg for macOS 12 or later, one for each chip: `EmergenceWorkbench_aarch64.dmg` for Apple silicon (M1 and later) and `EmergenceWorkbench_x64.dmg` for Intel. It carries the server, the screens and Node. Apple has not notarized it yet, so the first time you open it macOS asks you to confirm in System Settings.

## Install

1. Download the dmg for your chip from the [latest release](https://github.com/emergence-project/emergence-workbench/releases/latest) (under **Assets**; the two **Source code** files are not needed). Apple menu › About This Mac shows the chip. If Chrome blocks it as a dangerous file, open the downloads list (⋯ › Downloads) and choose **Download dangerous file** (or **Keep**) for it. The app is not signed and notarized yet, so the warning starts at the download.
2. Open the dmg and drag **Emergence Workbench** into **Applications**. **Do not open it from inside the dmg window.** macOS then runs a temporary copy, the approval in the next step sticks to that copy only, and the app in Applications still will not open.
3. Open it from Finder › Applications. macOS says it could not verify that the app is free of malware. Click **Done** (not Move to Trash). On macOS 14 or earlier the message and buttons differ; close it.
4. Within about an hour, open **System Settings › Privacy & Security**, scroll down to **Security**, and click **Open Anyway** next to the line about Emergence Workbench. In the dialog click **Open Anyway** again, then enter an administrator's password (a standard account cannot do this step).

macOS remembers this, so later openings go straight in. On macOS 14 or earlier you can instead Control-click the app in Applications, choose **Open**, then **Open** again.

**If it still does not open** (the Dock icon only bounces, or starting it from Terminal prints `killed`), quit it, run the line below once in Terminal, and open it again. It removes the downloaded mark from this copy of the app, so macOS stops checking it; use it only for a dmg downloaded from this repository's releases page.

```sh
xattr -dr com.apple.quarantine "/Applications/Emergence Workbench.app"
```

**Why the extra step.** Removing it needs an Apple Developer account to sign and notarize the app, which the project does not have yet. The dmg is built and checked on GitHub's machines ([release contract](../../.agents/reference/release-contract.md)); the app is sealed, so macOS reports an unverified developer rather than a damaged app. If you prefer not to open an app Apple has not checked, install from source instead (README, [mac-setup.md](mac-setup.md)).

**If something inside the app is blocked.** If macOS later says a file inside the app (for example a `.node` file) cannot be opened, click **Done**, then use **Open Anyway** for it in Privacy & Security the same way. If that keeps happening, use the `xattr` line above. Please report it as an issue too, so the next release can fix it.

**A Mac that already has the source install.** If the service from `scripts/install.sh` is there, the dmg app does not start its bundled server and uses that service's server instead, so that one server looks after the Mac's settings and projects. That is why no `server.log` appears below. The source app (`~/Applications`) uses its own identifier (`io.github.emergence-project.workbench.dev`), so the two apps do not mix up the Dock, Spotlight or window state. A source app made before Dec 14 needs one rebuild from the repository: `pnpm desktop:build` (`zsh scripts/make-app.sh` without Rust; [mac-setup.md](mac-setup.md)). To see the bundled server as a new user would, open it from a macOS account without the service.

## Good to know

- **What runs:** opening the app starts its own server on `127.0.0.1` with a new port and a one-time key; quitting the app (⌘Q) stops it. Nothing outside this Mac can reach it, and other user accounts on the same Mac cannot use it without the key. If this Mac also runs the app from source as a service, the app uses that server instead, and the source run's limit applies ([SECURITY.md](../../SECURITY.md)). What the app sends out is listed in [PRIVACY.md](../../PRIVACY.md).
- **Settings and logs:** `~/.config/research-workspace/`. Server log: `~/Library/Logs/io.github.emergence-project.workbench/server.log`.
- **git:** the app carries its own git, so you do not need the Xcode Command Line Tools. If the Mac already has git from the Command Line Tools, Xcode or Homebrew, the app uses that one.
- **Agents:** connect one AI account in Settings › Agents › Agent accounts and devices (ChatGPT, a Gemini API key or a Claude account; see the README). Without one only the agent features are off.
- **Manuscript PDFs:** need TeX (MacTeX or TinyTeX with `latexmk` and `xelatex`).
- **Updates:** the app tells you when a new release is out. Download the new dmg and replace the app in Applications; settings and projects stay. Until the app is notarized, confirm each new version once as above.
- **Uninstall:** move the app from Applications to the Trash. The settings folder and your project folders stay.
