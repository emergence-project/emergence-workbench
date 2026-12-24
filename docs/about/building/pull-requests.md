---
id: pull-requests
kind: norm
title: { ko: PR과 합치기, en: Pull requests and merging }
summary:
  en: What to keep when opening and merging a PR. How to batch, the PR description, the About piece, the high-risk areas the user approves, and the contract of the downloadable app.
skill: rw-pr
source: .agents/skills/rw-pr/SKILL.md
---
<!-- ko -->
<!-- en -->
- **Batch PRs.** No PR per small edit; changes to the same screen or feature, with the docs that go with them, go in one PR. File-safety fixes (lost or overwritten content) and unrelated changes go separately.
- **In the app, use the app tools.** A conversation inside the app opens its PR with `app_submit` instead of `git push` or `gh`, watches CI with `app_checks` and merges with `app_merge`. The `gh` commands below are for work outside the app.
- **Before opening a PR.** Run `pnpm type-check` and `pnpm test`. If a screen changed, also run `pnpm shots` and look at the before and after pictures yourself.
- **The PR description.** The title is one Korean line, shown as the "content" in the update history. The description lists what was left out on at least one `Not done:` line ("없음" when nothing). If a high-risk area changed, name it on the `High-risk area:` line of the PR template. If a protected path ("Never changed without permission" in the [development principles](#/about/principles)) changed, quote the user's permission on a `허락: <date> 「your words」` line. CI `protected` looks for this line and fails without it.
- **The spec line of a PR.** A PR that takes on a spec has one line `명세: <path> · <unit>` in its description (for example `명세: .agents/specs/133-dev-docs-screen.md · PR 4`). The app and other computers learn from it who has taken the work. On taking a spec, first open a draft PR with this line; for a conversation in the app, the app opens it. The rules for taking and handing over are in `.agents/specs/README.md`.
- **Work that does not overlap first.** Before taking a spec and before opening a PR, check whether it overlaps with work in progress (`pnpm agent:dev-status <spec number>`; in the app, "Overlapping files" of the tool `dev_status`). If it does, start with a part that does not overlap, or wait until the earlier work is merged.
- **Building side by side.** When several agents build one spec at the same time, each part gets its own files.
- **The About piece.** Changed About sections are listed in the PR-number piece `apps/web/src/about/prs/<PR number>.json` (for example `["project/flow"]`; keys are `<page>/<file name>`). Pieces keep several PRs from editing a section's `prs` line at once. In an app-fix conversation, `app_submit` writes it.
  - A `.md` section needs a one-line `summary` and the implementation file globs `code` in its front matter. The format is in `packages/core/src/about-md.ts`.
  - `scripts/ci/check-about.mjs` (`pnpm test`) points at the sections that list a changed file in `code`, or else at the sections changed together with that file in past commits. For an old section, read it and update any description that changed. For a section in the new format (app structure, features, extensions) it shows only the "Keep" and "Out of scope" lines; change the section, or rethink the change, only when the change breaks one of those lines or brings in out-of-scope work. To record why one still holds, write `소개: 그대로 — <reason>` in the commit message. The check blocks only a missing piece for a changed section.
  - Changing a symbol also updates the Symbols and meanings page.
- **Merging.** For a PR outside the high-risk areas, turn on auto-merge after opening it with `gh pr merge <N> --auto --squash --subject "<the PR's Korean title> (#N)"`. GitHub merges it once the required checks on main, `check`, `shots` and `protected`, are green on the last commit. A docs-only PR skips `check` and `shots`, and a skipped check counts as passing. A high-risk PR never gets auto-merge. When merging by hand, merge when CI has finished green on the last commit; never while it is running. If CI does not start after a PR is opened, start it with `gh workflow run ci.yml --ref <branch>`. Merge with `--subject "<the PR's Korean title> (#N)"`, because the update history reads commit titles.
- **After merging.** A Mac that runs the app from the repository folder goes back to `main` and restarts it with `pnpm service:restart`. A Mac that runs it from a separate app folder pulls the new version itself within 10 minutes, so it is not restarted. `zsh scripts/service.sh where` tells which folder the service runs from.
- **Outside contributions.** Outside opinions come through Issues and Discussions, code through fork PRs. Comments on issues and on outside PRs are posted only after the maintainer approves (handling rules in `.agents/reference/maintaining.md`).
- **GitHub settings.** Auto-merge and the permission check rely on three GitHub settings outside the repository. The first lets the repository use auto-merge (`allow_auto_merge`). The second is the required checks `check`, `shots` and `protected` in the main ruleset. The third is an Actions policy that allows `pull_request_target` only for `.github/workflows/protected.yml`. GitHub blocks `pull_request_target` in public repositories by default. Without this policy, `protected` cannot start, and because it is required, every PR is blocked. See the settings with `gh api repos/<repo>/rulesets` and `gh api repos/<repo>/actions/policies`. The ruleset has no bypass actors.
- **High-risk areas the user approves.** A PR that changes the files below gets no auto-merge and is merged through "Merging a high-risk PR" below. The list matches `apps/server/src/highRisk.ts`, and a test compares the two.
  - Permission and command checks: `packages/core/src/chat-*.ts`, `apps/server/src/agentPolicy.ts`, `apps/server/src/critical.ts`, `apps/server/src/agentLoopback.ts`, `apps/server/src/agentSandbox.ts` (not the other files the checks call)
  - Code that deletes files or branches by itself: `agentTidy.ts`, `appWorktreeTidy.ts`, and new code that does so
  - Code that merges files between two computers: `feedbackMerge.ts`, `gitsync.ts`, `gitSyncState.ts`
  - Secrets: `secretStore.ts`
  - CI and check scripts: `.github/`, `scripts/ci/`
- **Merging a high-risk PR.** Work from an approved spec is merged without asking again. There are five steps.
  - Review: a model other than the agent that made the change (Fable, or Opus when its limit is used up) reviews with only the requirements and the changed code. For permission and command checks, the decisions are also compared side by side with main.
  - Sort: only what must be fixed before the merge is "high". The rest, and problems that were there before, do not block the merge; fix them or write why they wait.
  - Review again: if something "high" was fixed, the fixed version is reviewed again. If not, the agent reads the fixes itself.
  - Record: the PR description lists the reviewed commit and the model, what was found and fixed, the remaining risk and the tests not run. The `허락:` line quotes the words that approved the spec.
  - Merge: when the done conditions are met, nothing "high" is left and CI is green on the last commit, merge. If the work differs from the spec, something "high" is left or a decision became lighter, ask about that only.
- **Downloadable builds (11/27).** What goes into an installer or dmg (the window `desktop/`, the bundler `scripts/bundle-app.mjs`, the server and screen code it bundles) follows the contract in `.agents/reference/release-contract.md`.
  - Nothing in the build relies on the repository folder, development tools, paths of the machine that built it, or the maintainer's servers or accounts. Anything that sends something to the maintainer stays off until the user turns it on.
  - Only the shared Google OAuth client (desktop app) goes into the build as an exception; its value is added from a CI secret at bundling time and is not in git.
  - A release carries only files that passed `scripts/ci/release-gate.mjs` (the gate); until a Mac dmg is notarized, it is attached with the Open Anyway steps (user decision, 12/12, `.github/workflows/desktop.yml`). When the gate blocks a build, fix the cause instead of turning the check off or working around it. What it guards is under "Public" in [Repositories, servers and accounts](#/about/building/repositories).
