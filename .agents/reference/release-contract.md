# Release contract

[한국어](#한국어)

What every downloadable build of this app must satisfy before it reaches someone else's computer, and the check that enforces each rule. The rules are not specific to this app: any app that is built on a developer's machine and handed to other people can adopt the same contract and the same kind of gate.

The failure this contract prevents: an app that works on the machine that built it, because that machine has the source checkout, the developer tools, the developer's accounts and a warm cache, and fails or is blocked everywhere else.

## The rules

| # | Rule | Enforced by |
| --- | --- | --- |
| 1 | **The artifact is the product, not the checkout.** A release is a file built by CI. It runs without the source tree, git history, package managers or compilers, and contains no path of the machine that built it. | `scripts/ci/release-gate.mjs`: scans the bundle's text files for the build machine's home and checkout paths, then starts the bundled server from the installed (Windows) or dmg-extracted (Mac) copy with an empty home folder and a `PATH` without developer tools (`scripts/ci/desktop-smoke.mjs --standalone`). |
| 2 | **One version, decided once.** CI decides the release number in one step (`version` job in `.github/workflows/desktop.yml`) and passes it to everything that records it: the installer or app metadata and the server's `build.json`, which the update check compares with the latest release. Version fields in the repository (`tauri.conf.json`, `package.json`, `Cargo.toml`) are development placeholders. | The gate fails when `build.json` or the app metadata (Mac `Info.plist`, Windows file version) differs from the release number. |
| 3 | **Opens without workarounds, or names the one step.** The goal on macOS is an app signed with a Developer ID, notarized and stapled. Until the maintainer has an Apple Developer account (user decision, 12/12), Mac builds are released sealed with an ad-hoc signature, and the release notes and [install-mac.md](../../docs/guides/install-mac.md) give the one step a person takes the first time (Open Anyway in System Settings). Every Mac build is at least sealed, so macOS reports an "unverified developer", not a "damaged" app. Windows installers are not signed yet; the "Windows protected your PC" prompt is documented in [install-windows.md](../../docs/guides/install-windows.md). | The gate always requires a sound bundle signature (`codesign --verify --deep --strict`) and records `trusted` (Developer ID + notarized + stapled). The release job attaches Mac dmgs whose gate result is `ok`, with the Open Anyway note when `trusted` is false; with signing keys present the gate fails unless the build is trusted. For an untrusted build the gate also starts the bundled server from a copy marked as downloaded and records the result as a note that does not fail the gate. |
| 4 | **Nothing reaches the maintainer by default.** A feature that sends anything to a server or account the maintainer controls is off until the user turns it on, and is listed in [PRIVACY.md](../../PRIVACY.md). | No feature sends anything to the maintainer today: the feedback relay was removed on 12/12, and outside users send feedback as GitHub issues. `desktop-smoke.mjs` (run by the gate on the released files) fails if the feedback state of a freshly started app has a relay field again. A new maintainer-bound feature adds its own check there. |
| 5 | **Code and personal data live apart.** The repository and the bundle hold no one's private records; examples and fixtures are invented. The maintainer's private material lives in a separate private repository. | Code review, and rule 1's path scan for accidental local paths. |
| 6 | **A public channel and an update feed.** Releases are published on this public repository; the installed app checks the latest release and offers the installer for its own OS and chip (`apps/server/src/releaseCheck.ts`). Asset names carry no version, so `releases/latest/download/<name>` always points at the newest file. | The release job names the assets; `releaseCheck.test.ts` checks that each OS and chip finds its file. |
| 7 | **Checked on a clean machine before release.** Only files that passed the gate on a fresh CI runner are attached to a release. | `desktop.yml`: the `release` job runs after the gates and uploads only what passed. |

**Exception to rules 1 and 4 (user decision, 11/30):** the installed app carries a shared Google OAuth client ID (Desktop app type) so that connecting Google is one button. The user can switch to a client they made themselves under Advanced settings, and if the shared client stops working, everything outside the Google connection keeps working. Sign-in data travels only between Google and the user's computer (the calendar is read from its iCal address, not through this client, since 11/30). The client comes from the repository secrets `RW_GOOGLE_CLIENT_ID` and `RW_GOOGLE_CLIENT_SECRET`, which `scripts/bundle-app.mjs` writes to `app/google-public.json` in the bundle (never to git); without them the app behaves as before. `desktop-smoke.mjs` checks that the server reads it and that `GET /api/google` reports only `builtIn`, never the values.

## How a release runs

1. Actions › **Desktop** › Run workflow with "release" on (or push a `v*` tag).
2. `version` decides the number. `windows` and `mac` build with that number; each Mac chip is built and launched on a runner of that chip (`macos-latest` for arm64, `macos-15-intel` for x64).
3. Windows: the NSIS installer is installed silently on the runner and the gate runs on the installed folder. Mac: the dmg is mounted, the app copied out, and the gate runs on that copy; if the build is trusted, the bundled server is started from a copy marked as downloaded (`com.apple.quarantine`). If it is not, the server is started from the copy as is, and once more from a marked copy as a note.
4. `release` creates the tag and release and attaches the files that passed, with the Open Anyway note for Mac dmgs that are not notarized. If the Mac jobs fail, the Windows installer is still released; the Mac dmgs are left out.

The gate prints a table to the run's summary. To run it on a local build:

```sh
zsh scripts/make-desktop.sh --standalone        # or build a dmg with the Tauri CLI
node scripts/ci/release-gate.mjs --dmg "<file>.dmg" --launch [--version 0.3.3] [--require-trusted]
```

## Turning on Mac signing (maintainer)

This needs an Apple Developer Program membership. Add these repository secrets (Settings › Secrets and variables › Actions):

| Secret | Value |
| --- | --- |
| `APPLE_CERTIFICATE` | The "Developer ID Application" certificate with its private key, exported as `.p12` and base64-encoded (`base64 -i cert.p12`) |
| `APPLE_CERTIFICATE_PASSWORD` | The password chosen when exporting the `.p12` |
| `APPLE_SIGNING_IDENTITY` | The certificate's name, e.g. `Developer ID Application: Name (TEAMID)` |
| `APPLE_ID` | The Apple ID used for notarization |
| `APPLE_PASSWORD` | An app-specific password for that Apple ID (appleid.apple.com) |
| `APPLE_TEAM_ID` | The 10-character team ID |

With them, release runs sign the bundled native parts and the app, notarize and staple it, and the gate requires the result to be trusted; the Open Anyway note then drops out of the release notes. Update [install-mac.md](../../docs/guides/install-mac.md) and the README's install section in the same change. Pull request runs never sign or notarize (they build an ad-hoc test dmg). The signing path has not run yet; the first signed release run is its test, and a failure there releases no Mac file.

## Known gaps

- **git on a new Mac.** The Mac app carries git built from git's own source (`GIT_SOURCE` in `scripts/bundle-app.mjs`), like the Windows installer carries MinGit. The window puts it ahead of `/usr/bin` only when `xcode-select -p` finds no developer git, because `/usr/bin/git` is then only the stub that offers to install the Command Line Tools. CI runners have the tools, so the smoke run puts the bundled git first itself; nobody has yet opened the app on a Mac without them.
- **Windows signing.** Not signed; see [install-windows.md](../../docs/guides/install-windows.md).
- **Intel runners.** `macos-15-intel` is GitHub's last Intel runner (until 2027). Launching the x64 build on an Apple-silicon runner through Rosetta does not stand in for an Intel Mac (the server's git calls fail on arm64-only developer tools), so when that runner goes, decide whether to stop the x64 dmg or release it without the launch check.
- **First opening of an unsigned Mac build.** The gate cannot press Open Anyway, so what a person sees after it is checked only on a real Mac. The marked-copy note above shows whether macOS blocks the bundled native parts when they are loaded directly.
- **Rule 4** has no maintainer-bound feature to check today; the gate only checks that the feedback relay has not come back.

---

## 한국어

이 앱의 내려받는 빌드가 다른 사람의 컴퓨터에 닿기 전에 지켜야 할 것과, 규칙마다 그것을 강제하는 검사. 이 앱만의 규칙이 아니라, 개발자의 컴퓨터에서 만들어 다른 사람에게 건네는 앱이라면 같은 계약과 같은 관문을 쓸 수 있다.

막으려는 실패: 만든 컴퓨터에는 소스 폴더 · 개발 도구 · 개발자 계정 · 데워진 캐시가 있어서 거기서는 되고, 다른 곳에서는 실패하거나 막히는 앱.

| # | 규칙 | 강제하는 것 |
| --- | --- | --- |
| 1 | **제품은 저장소 폴더가 아니라 CI가 만든 파일이다.** 소스 · git 이력 · 패키지 관리자 · 컴파일러 없이 돌고, 만든 기계의 경로를 담지 않는다. | `scripts/ci/release-gate.mjs`: 묶음의 글 파일에서 만든 기계의 집 폴더 · 저장소 경로를 찾고, 깐 폴더(윈도우) · dmg에서 꺼낸 앱(맥)의 묶은 서버를 빈 집 폴더와 개발 도구 없는 `PATH`로 켠다(`desktop-smoke.mjs --standalone`). |
| 2 | **판 번호는 한 번 정한다.** CI의 `version` 일이 정하고, 그 번호를 기록하는 모든 곳(설치 파일 · 앱 정보, 업데이트 확인이 쓰는 서버 `build.json`)에 넘긴다. 저장소의 번호 칸은 개발용 자리표시다. | `build.json`이나 앱 정보가 릴리스 번호와 다르면 관문 실패. |
| 3 | **우회 없이 열리거나, 한 단계를 밝힌다.** 맥의 목표는 Developer ID 서명 · 공증 · 스테이플. 관리자가 Apple 개발자 계정을 마련하기 전까지(12/12 사용자 결정) 맥 빌드는 임시 서명으로 봉인해 내고, 처음 열 때 사람이 하는 한 단계(시스템 설정의 「그래도 열기」)를 릴리스 안내와 [install-mac.ko.md](../../docs/guides/install-mac.ko.md)에 적는다. 맥 빌드는 적어도 임시 서명으로 봉인해 "손상됨"이 아니라 "확인되지 않은 개발자"로 보이게 한다. 윈도우는 아직 서명하지 않고 "PC 보호" 창을 안내한다. | 관문은 늘 묶음 서명이 온전한지 보고 `trusted`(Developer ID + 공증 + 스테이플)를 적는다. 릴리스는 `ok`인 dmg를 붙이고, `trusted`가 아니면 「그래도 열기」 안내를 단다. 서명 열쇠가 있으면 trusted가 아닐 때 관문이 실패한다. trusted가 아닌 빌드는 내려받은 표시를 붙인 사본으로도 서버를 켜 보고, 관문을 막지 않는 참고 줄로 적는다. |
| 4 | **기본값으로 관리자에게 아무것도 가지 않는다.** 관리자의 서버 · 계정으로 무엇이든 보내는 기능은 사용자가 켜기 전에는 꺼져 있고 PRIVACY.md에 적혀 있다. | 오늘은 관리자에게 무엇이든 보내는 기능이 없다: 피드백 중계는 12/12에 지웠고, 바깥 사용자는 GitHub 이슈로 피드백을 보낸다. 관문이 받은 파일에 돌리는 `desktop-smoke.mjs`는 처음 켠 앱의 피드백 상태에 중계 칸이 다시 생기면 실패한다. 관리자에게 가는 기능을 새로 만들면 거기에 검사를 더한다. |
| 5 | **코드와 개인 기록은 따로 둔다.** 저장소와 묶음에 누구의 개인 기록도 없고, 예제는 지어낸 것이다. 관리자의 개인 자료는 별도 비공개 저장소에 있다. | 코드 검토, 그리고 1의 경로 검사. |
| 6 | **공개 채널과 업데이트 피드.** 릴리스는 이 공개 저장소에 내고, 설치한 앱은 최신 릴리스를 보고 자기 OS · 칩의 설치 파일을 알린다(`releaseCheck.ts`). 파일 이름에 번호를 넣지 않아 `releases/latest/download/<이름>`이 늘 최신을 가리킨다. | 릴리스 일이 이름을 붙이고, `releaseCheck.test.ts`가 OS · 칩마다 파일을 찾는지 본다. |
| 7 | **내기 전에 깨끗한 기계에서 본다.** CI 새 기계에서 관문을 통과한 파일만 릴리스에 붙는다. | `desktop.yml`의 `release` 일. |

**규칙 1 · 4의 예외:** 공용 Google OAuth 클라이언트 ID(데스크톱 앱)는 설치판에 넣는다(11/30 사용자 결정). 사용자는 고급 설정에서 직접 만든 클라이언트로 바꿀 수 있고, 공용 클라이언트가 멈춰도 구글 연결 밖의 기능은 그대로 돈다. 로그인 · 달력 자료는 구글과 사용자 컴퓨터 사이만 오간다. 값은 저장소 비밀값 `RW_GOOGLE_CLIENT_ID` · `RW_GOOGLE_CLIENT_SECRET`에서 와 `scripts/bundle-app.mjs`가 묶음의 `app/google-public.json`에 적고(git에는 넣지 않는다), 없으면 앱은 예전처럼 돈다. `desktop-smoke.mjs`가 서버가 그 파일을 읽는지, `GET /api/google`이 `builtIn`만 알리고 값은 보내지 않는지 본다.

**맥 서명 켜기(관리자):** Apple Developer Program 가입이 필요하다. 위 영어 절의 표대로 저장소 비밀값 여섯 개를 넣으면 릴리스 실행이 묶음 안의 네이티브 부품과 앱을 서명하고 공증 · 스테이플하며, 관문이 trusted를 요구한다. 그러면 릴리스 안내의 「그래도 열기」 줄이 빠진다. 같은 변경에서 install-mac 문서와 README의 설치 절을 고친다. PR 실행은 서명 · 공증하지 않는다. 서명 경로는 아직 한 번도 돌지 않았다: 첫 서명 릴리스가 그 시험이고, 거기서 실패하면 맥 파일은 나가지 않는다.

**알려진 빈틈:** 서명 · 공증 전 맥 빌드를 처음 열 때 「그래도 열기」 뒤에 사람이 보는 것은 관문이 누르지 못해 실제 맥에서만 확인된다(내려받은 표시 사본의 참고 줄은 묶은 네이티브 부품을 바로 불렀을 때 macOS가 막는지만 보여 준다). 맥 앱은 git 소스에서 만든 git을 품는다(`scripts/bundle-app.mjs`의 `GIT_SOURCE`, 윈도우는 MinGit). 창은 `xcode-select -p`가 개발자 도구의 git을 찾지 못할 때만 그것을 `/usr/bin` 앞에 둔다(그때 `/usr/bin/git`은 명령줄 도구 설치를 묻는 껍데기다). CI 기계에는 도구가 있어 켜 보기가 묶은 git을 스스로 앞에 두고 본다. 도구 없는 맥에서 앱을 열어 본 사람은 아직 없다. 윈도우 서명 없음. x64 dmg는 GitHub의 마지막 인텔 기계(`macos-15-intel`, 2027년까지)에서 만들고 켜 본다. arm64 기계에서 Rosetta로 켜면 인텔 맥을 대신하지 못한다(서버가 부르는 git이 arm64 전용 명령줄 도구를 읽지 못한다). 규칙 4는 오늘 검사할, 관리자에게 가는 기능이 없다. 관문은 피드백 중계가 돌아오지 않았는지만 본다.
