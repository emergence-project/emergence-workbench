# The development method: fix it while using it, and keep the reason

[한국어](development-method.ko.md)

One person builds this repository together with coding agents. The person uses the app, leaves feedback, sets the goals and judges the results. Agents make the changes, test them and write the records. This page describes the loop, the reason for each step, and what did not work.

- **To bring it to another project**, read the porting guide [ports/development-method.md](ports/development-method.md) (Korean). It has the order of steps and a checklist.
- **What is public.** Anyone can read the documents and conventions of this method. The feature where agents fix the app from feedback inside the app exists only in the maintainer's app (one with push access to the app repository). You can use the method without the app.

## One turn of the loop

```
feedback while using → spec and approval → read earlier decisions → fix in a separate folder
        ↑                                                                   ↓
next agent reads it ← check in the running app ← merge ← checks · independent review · docs
```

| Step | What happens | Why |
| --- | --- | --- |
| 1. Leave feedback on the spot | Point at a part of the screen and write a fix, a question or a suggestion. The screen address, part name, picture and app version are attached | Nobody has to explain "where" again. A thought that is not written down at once is lost |
| 2. Turn it into a spec | The agent writes the goal, the done conditions, and what changes and what stays. The person reads it and approves the build. Small bugs are fixed right away | A misunderstanding is corrected before any code is written. You can only tell that work is done if the end was set first |
| 3. Read earlier decisions | The agent reads the purpose, the things to keep and the decisions in the document that covers the file | An agent in a new conversation does not know the last one. This keeps it from undoing something that was done on purpose |
| 4. Fix in a separate folder | Every conversation gets its own branch and work folder. The folder of the app in use is not touched | Several agents can work at once without overwriting each other, and the app in use does not break |
| 5. Self-check | The agent runs the type check, the tests of what changed and screenshots; CI runs everything again. A bug fix states its root cause in the commit | An agent saying "done" is not evidence. Code checks the conditions for merging |
| 6. Another model reviews risky parts | When a PR changes high-risk files (permissions, deleting, secrets, CI), a different model that did not write it reviews it, given only the request and the diff | The author does not doubt its own assumptions. Reviewing every PR would be slow, so only risky parts need it |
| 7. Update the documents in the same change | When behavior changes, the About page of that feature changes in the same PR | The documents are the input of step 3. If they are fixed "later", the next agent reads something wrong |
| 8. Check in the running app and close | After the merged version reaches the app, the person looks at the screen and approves, or sends it back with a reason | Passing tests and being what the person wanted are different things. The reason for sending it back becomes a lesson for the next fix |

There is one more loop around this one: **rules and documents are reviewed too.** Each rule has a reason, something to measure and a date to look again, and a rule without effect is lifted.

## The person approves twice

- **Approve to build.** Before code changes, the person reads the spec and answers "Build it like this?". Approving a spec also approves the changes within it and their merge (for high-risk PRs, see below).
- **Check the result.** After the merge, the person looks at the running app and answers "Is it right?". A reported result with no answer for 7 days counts as done.

**A high-risk PR has one more.** When another model has finished its review and CI is green, the user allows the merge of that commit on a card. No card opens when the approved spec names those high-risk files and the review found nothing of high severity. A PR that changes permission checks, isolation, the merge gate or CI always asks.

In between, the agent does not ask, except for five things: the goal or done conditions change; the work cannot be undone with git; the work is not in the spec; the result did not finish as the spec said; or the work would change a decision the user already made. A PR that is not high-risk merges when CI is green. Details: [core principles](../.agents/rules/working.md), [the spec of a feedback item](about/feedback/work-spec.md)

## Four kinds of documents

The documents that the next agent reads have different jobs. Each fact is written in one place, and the others link to it.

| Document | The question it answers | Where |
| --- | --- | --- |
| About | Why does this feature exist, and what must be kept? | [`docs/about/`](about/index.yaml) |
| Decisions | What did the user say to always follow? | [`.agents/decisions.md`](../.agents/decisions.md) (Korean) |
| Specs | What does this piece of work change, and how far? | [`.agents/specs/`](../.agents/specs/README.md) (Korean) |
| Rules and skills | How do we work? | [`.agents/rules/`](../.agents/rules/development.md), [`.agents/skills/`](../.agents/skills/) |

Each About page lists the code files it describes in its header, so `pnpm agent:about <file to change>` finds the page to read. Texts that the user decided (rules, goals, decisions and so on) cannot be changed without permission: a PR that changes one must quote the user's words in its description to pass CI ([`protected.yml`](../.github/workflows/protected.yml)).

## Numbers

Counted on `main` at `d1e964a`, 2026-12-28. The first commit was on 2026-10-08.

| Counted | Value | How |
| --- | --- | --- |
| Commits | 2060 | `git log --oneline` |
| Merged PRs | 1906 (October 325, November 515, December 1066) | commits whose title ends in `(#number)` |
| Commits that state a root cause | 287 | `git log --grep='근본 원인'` |
| Test files | 933 | files with `.test.` in the name |
| About pages | 190 | `.md` files in `docs/about/` |
| Rules and experiments on the list | 55 (40 rules, 15 experiments) | [`registry.json`](rules/registry.json) |

**What these numbers do not say.** Nobody built the same app in another way, so there is nothing to compare with. We do not know how much this method sped up development. The number of PRs measures amount of work, not quality. The parts were not all there from the start either: feedback came on the first day (10/08), a work folder for each conversation on 10/22, the rule review on 11/27, the high-risk gate on 12/01 and the spec folder on 12/09.

## What did not work

The evidence is in the entries of [`registry.json`](rules/registry.json).

- **A check that asks for a sentence became a formality.** Screen PRs had to update the About or write "unchanged"; 312 of 784 commits wrote only that line, and wrong pages still got through. The check now only points to the related pages.
- **A rule stayed although nobody followed it.** "One open PR at a time" was broken by 335 of 398 PRs in November, and no PR was reverted because of it. The rule was relaxed.
- **A test that fixed a number caught nothing.** The test on the number of screenshots caused 7 of the 19 most recent CI failures, and each time only the number was changed. The number was removed.
- **A feature was built before anyone checked the need.** Flows were not opened once in real research for two weeks, so they are on hold.
- **PRs were merged without a review.** The high-risk gate was built after we saw that the last 60 PRs had been merged with no review by a person.
- **A test nearly broke the computer.** A check that generated random commands filled 364 GB of disk. Such checks now run only through [a runner with limits](../scripts/agent-contained.mjs).

Two lessons came out of this. A new rule gets a date to look at it again. What a machine can judge becomes a check, not a request in prose.

## Read more

- [Feedback convention](feedback/README.md) (Korean): who writes which file, and how to tell whose turn it is
- [How agents fix the app](about/settings/how-agents-fix-the-app.md): the loop as it runs inside the app
- [Rule review](rules/README.md) (Korean): how rules are added, measured and lifted
- [PRs and merging](../.agents/skills/rw-pr/SKILL.md) (Korean): high-risk areas and the order of merging
