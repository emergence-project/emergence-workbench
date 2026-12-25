---
id: feedback-rules
title: { ko: 피드백 처리 규칙, en: Feedback handling rules }
summary:
  en: The rules an agent keeps when it handles app feedback. Taking an item, files and permissions, answers by type, handling again, comments, the fields of the handling record, handling closed together, writing the report as a work spec, and reporting app problems met while working.
code:
  - apps/server/src/agentFeedbackTick.ts
  - apps/server/src/mcpChats.ts
  - packages/core/src/feedback-buckets.ts
mcp: [feedback_turns, feedback_read, feedback_answer, feedback_release]
skill: rw-feedback
source: .agents/skills/rw-feedback/SKILL.md
---
<!-- ko -->
### 결정
- **피드백 처리 규칙의 정본은 이 절이다. `docs/feedback/agent.md`는 이 절을 가리키는 한 줄만 남긴다.** (2026-12-04)
  - 까닭: 설치판은 `docs/` 바로 아래의 `.md`만 묶어 `agent.md`가 빠졌고, 그래서 앱 안 에이전트가 규칙을 읽지 못했다. 다른 앱도 같은 저장소의 이 파일을 읽는다.
  - 출처: 사용자 승인(12/4 D 설계도).
- **이 절은 규범 절이 아니다. 앱 고치기 대화 전부가 아니라 피드백 대화(받는 지침), 앱 밖 에이전트(스킬 `rw-feedback`), 앱을 쓰는 에이전트(MCP `about`)만 받는다.** (2026-12-04)
  - 까닭: 규범 절은 모든 앱 고치기 대화가 전문을 받아, 피드백을 다루지 않는 대화에 긴 글이 들어간다.
- **관리자 개인 `CLAUDE.md`의 피드백 처리 줄 가운데 이 절에 없던 것(「진행」 안내, `theme` · `clean` 칸의 뜻, 지운 원문의 월별 보관, 시안의 디자인 값, 처리 기록 올리기)을 옮기고 그 파일을 지웠다.** (2026-12-04)
  - 출처: 사용자 승인(12/4 D 설계도).

<!-- en -->
- The rules a coding agent keeps when it handles feedback in an app that uses the [feedback protocol](docs/feedback/README.md). This section is the source of truth, and `docs/feedback/agent.md` in the protocol folder points to it. Rules an app adds (where and when records are pushed, and so on) go in that app's `AGENTS.md`. When the two differ, the app's rules win.
- **Start.** Work starts from the list of items that are the agent's turn. When the workbench app runs, use its MCP tools before shell commands (12/1): `feedback_turns` (the list) → `feedback_read` (one item in full; `take: true` takes it) → `feedback_answer` (the app writes the handling record for you). The output is short, needs no usage reading, and asks no permission per command. Without the app (in the cloud, for example) use `pnpm agent:feedback <feedback folder>`. Taking follows section 0 unchanged.
  - What to do for each reason: `new` → section 3, `rework` · `proceed` · `edited` → section 4, `comment` → section 5, `hold` → write what to ask the user as `ask`.
  - When you tell the user what to press "if you want it built", say Proceed. Approve means finishing as it is.
- **0. Taking an item (when more than one handler works).** A scheduled task and a conversation working together could handle the same item twice. So `pnpm agent:feedback` takes items by default (11/9): it pulls only when behind (a merge when there are unpushed merge commits, otherwise a rebase; on a conflict it stops and leaves the repository as it was, 12/1), writes the items in turn into `handoff.yaml` as `<key>: { machine: <name>, at: <time> }`, and commits and pushes that file alone. If the push is rejected, it undoes, pulls again and starts over.
  - When you start, run `pnpm agent:feedback <feedback folder> --me <name>`. Without a name it uses `FEEDBACK_AGENT`, and without that `agent-<computer name>`. To only look, use `--peek`.
  - Handle only the items on the list. Do not handle items shown as "taken elsewhere" (whoever pushed first keeps them).
  - Right before writing the handling record, run it once more with the same name to check the turn (this also refreshes the take time). A take is released by itself after three hours. Each line of `handoff.yaml` has `until:` (when it is released), and released lines are removed when the file is written. When you stop without handling, release this name's takes with `--release` (with the app MCP, `feedback_release`). The feedback screen shows who took an item and when it is released, and × releases it at once.
  - If the user replies to the item after it was taken, that is a new turn and the earlier take is ignored. Times are compared in the time zone of the computer running the app. Where the app runs in UTC (the cloud), use the `timezone` the app wrote in `cloud.yaml`, or add `TZ=<that zone>` when there is none.
  - With the workbench MCP, `take: true` on `feedback_read` does the first take, and `feedback_answer` does the turn check right before writing (the name is `me`, with the same default). If another name or an app conversation took the item, both refuse and write nothing. A feedback conversation in the app was given its item by the app, so it does not take it again.
  - Make one mockup per handling. If the item already has a mockup address, change that mockup instead of making a new one.
  - A conversation the app opens handles one feedback item (12/2, protocol section 6, "one conversation per feedback item, then rest"). Writing that item's handling in the handling record is the report, and when the turn ends the conversation rests until the user answers. When new text comes for the same item (a comment, revise request, proceed or discuss), the app sends it to the same conversation: read the earlier handling and conversation and continue, and do not handle other items. If another item must change too, ask through the handling record's question.
- **1. Files and permissions.**
  - Never edit the original text. The app keeps appending to the end of the same file.
  - Only the app writes the user's answer file. Agents only read it.
  - Write handling records in one place only, the handling record file. Read and write it as YAML or JSON, not by string replacement, so it does not break.
  - Never change the type. Even if it seems wrong, handle it as that type and say so in one line in the answer.
- **2. Before handling.**
  - If the item has a screen picture, look at it first. The sample screen and the user's screen can differ.
  - Before answering "fixed" or "already so", reproduce the situation the user described (including settings turned on or off).
  - When reusing an earlier answer, check that it still holds for the current app.
  - An item whose info line has `- 남긴 이: 중앙 대화` (by: central) was left by the central conversation, which put the user's words into an item during a conversation (workbench MCP `feedback_add`, 11/30). Since 12/1 it arrives only after the user presses "Post" on that conversation's card, with the confirmation written alongside. Either way it reaches the agent's turn (`new`) only after the user confirmed it, so the handler does not ask again. If the user wrote something with that proceed, read it as an edited instruction and handle the item by its type.
  - Items before confirmation do not appear on the agent's list (protocol section 6, item 0). But when the user discusses instead of confirming, or comments after stopping, the item becomes the agent's turn (`discuss` · `comment`) while still unconfirmed (12/1). Then do not handle it: answer a discussion only with an asking answer (`확인 필요`, or `동의` for a suggestion) and `ask`, and only reply to a comment. The app refuses 반영, 답변, 거절, 나중에 and 보류.
  - Known limit (12/1): a reply to a comment on an item with no handling record (stopped before confirmation) becomes a handling entry without `state`, which the workbench does not read. So the item stays the agent's turn (`comment`) after the reply, and the user does not see the reply.
  - Even if the user says "proceed" in that conversation, do not write the confirmation for them (the app refuses). Ask them to press Proceed on the feedback screen. Never write a confirmation by editing the user's answer file (`reviews.yaml`) either.
- **3. Answers by type.**
  - Fix (수정): fix it right away. Do not fix, and ask instead, when the change loses content or cannot be undone, conflicts with an earlier decision or the design standards, or can be read more than one way. The state is `반영`, `확인 필요` (+ `ask`) or `거절` (+ reason).
  - Question (질문): only answer; do not change that code. If you find a bug while answering, do not fix it; ask "Turn this into a fix?" as `ask`. The state is `답변`.
  - Suggestion (제안): judge it critically for structure, design, usability and long-term direction. Even if you agree, do not build it before the user proceeds. The state is `동의`, `나중에` or `거절`.
  - The first line of the answer starts with one fixed phrase: `수정 완료 (#PR)` (fixed, or already so + picture) · `확인 필요` · `답변: 있음` · `답변: 없음` · `답변: 일부` · `의견에 동의 (작음 · 중간 · 큼)` · `나중에` · `거절`. Do not mix what to fix and what was fixed in one answer.
  - Use the screen's words. Instead of file paths or internal words, use names the user can find on screen. Attach a picture to an answer that says it is done.
  - Build the shape, place and target the user chose as they are. If you think another way is better, ask before building.
  - Before adding a button or link, check whether something already does the same job.
  - An answer that proposes or asks about changing how a screen looks shows mockups of now and after. With two or more options, give a picture for each. Mockups use the color and type values of the app's design tokens (`tokens.css`).
- **4. Handling again (revise request, proceed, discuss).**
  - A revise request (`반려`) means the item was not handled; handle it again. `note` is the reason. A revise request on a 거절 or 나중에 item is the user's decision, so build it as asked.
  - Proceed: handle as asked, follow `note` if there is one, and write `state: 반영`. A proceed on an answer that reported a result means "right, go on with more", so do not undo the earlier handling; do what `note` adds. It does not count as a revise request.
  - Discuss: do not fix. Answer what `note` raises with mockups (now and after, one per option) and questions, and write `state: 확인 필요` (`동의` for a suggestion) with `ask`. Build only after the user proceeds.
  - When handling again, move the earlier understood · cause · note · commit · handled_at · by into `revised:` with `at: <that answer's at>`, replace the fields above with the new text, and write `rework: <that answer's at>`.
  - When redoing a revise request, write `miss` (unclear answer · incomplete fix · misread · new request · discussion) and `lesson` (one line: next time do this) on that `revised` entry. The agent tool shows recent lessons at the start of the next session.
  - If the user edited the text after it was handled (`edited` > `handled_at`), read it again and handle it.
  - When the user says proceed, approve, revise, stop or discuss in the conversation handling the item instead of on the feedback screen, write it with `verdict` on `feedback_answer` (their words as `verdictNote`). It is saved in `reviews.yaml` as if chosen on the screen. Sent with a new handling, the app writes the verdict first. The agent never gives a verdict on its own. If either the verdict or the handling is refused, neither is written (12/1). The proceed (confirmation) of an unconfirmed central item cannot be written this way (section 2).
- **5. Replying to comments.**
  - A comment does not change the handling. Do not handle again; only reply.
  - Add `{ at: <now>, to: <the comment's at>, note: <reply>, by: <agent> }` to that entry's `replies:` in the handling record.
  - If the user edited the comment after your reply, read it again and reply.
  - A comment saying "I don't see it · it's the same · it doesn't work" is not a question; it means the fix did not land. Reproduce and fix as for a revise request, and attach a picture to the reply.
  - If a comment brings a new idea (another feature or screen), do not just reply; ask with `ask` whether to handle it separately ("Take this as a new suggestion?").
  - **Text without a kind (12/23).** With auto handling on, the user talks right in the handling conversation without picking a kind. A comment whose reason line says "종류를 고르지 않은 말" (text without a kind) is the same. Do not only reply; read what the user means.
    - When what is to be built changes in the talk, write a new version of the report (section 9).
    - Read only clear words such as "go ahead" or "with option A" as approval and write them as `verdict` (section 4). When unclear, do not build; ask back.
- **6. Fields in the handling record.**
  - For each item write `state`, `theme` (the group the agent put it in), `clean` (the original text with its grammar corrected), `understood` (the request as read), `cause`, `note` (the handling), `commit`, `handled_at`, `by`. When the user must answer, write `ask` (one sentence). When the app has versions, write `version`; for handling closed together with the user, write `confirmed` (section 8).
  - Write `handled_at`, `revised.at` and `replies.at` in the time zone of the computer running the app, without a zone mark. Writing another zone puts the turns out of order.
  - A handling that changes a screen puts one picture before the fix and one after it in the pictures folder, and writes `pictures: [before, after]`. Do not combine before and after into one picture.
  - Mockups are `mockups: [picture or html path]` (inside the pictures folder). In an app conversation, send the names of mockups in the work folder's `mockups/` as `mockups` on `feedback_answer` (`replies[].mockups` on a reply), and the app moves them into the pictures folder. A picture and an html with the same name are one mockup. Sending only `mockups` without `state` after a handling adds them to the current handling. When the user asks to drop mockups that will not be used, `dropMockups: [names]` takes them off that item's answers (current handling, `revised`, `replies`). The original text, verdicts, comments and before/after pictures cannot be taken off (11/24).
  - For repeated reports, keep the newest item as the representative and write `merged_into: <representative key>` on the others.
  - Pushing (workbench): records written with `feedback_answer` are pushed by the app. When writing files without the app, do not make a commit that pushes only handling records. After the app PR is merged, push that session's records to the personal repository's main in one commit. Before pushing, pull with rebase to take in what the app appended. Do not leave an "in progress" record before fixing; push only an `ask` that needs the user's answer right away.
- **7. Tidying and making rules.**
  - The original text of approved items may be moved into the feature descriptions in the app's About, or deleted. Do it all at once so it does not clash with what the app appends, and tell the user. Deleted originals are condensed into decisions by group and grouped lessons in `archive/<year-month>.md` in the feedback folder (10/31 user decision).
  - When the same cause of mistake builds up more than three times in 30 days, propose to the user one rule sentence that prevents it. The user decides whether it becomes a rule.
- **8. Handling closed together with the user is not put up for approval again (12/1).** If the feedback screen asks again for approval of a handling that the user fixed and checked together with the agent in a conversation they opened, the same check happens twice (12/1 user decision). For such a handling, also write `confirmed: <now>` (no zone mark, `YYYY-MM-DDTHH:MM`, equal to or after `handled_at`) in the handling record. The turn calculation then treats the item as done instead of the user's turn (protocol section 6, items 3 and 5). Write it only when all of the following hold. If any does not, do not write it, and the user approves on the screen as usual.
  - The user was in that conversation: they opened it, instructed and answered. Scheduled tasks, feedback conversations the app opened by itself, the app's central conversation and sub-agents cannot write it (the path where the app writes for you, `feedback_answer`, has no such field).
  - The user saw the result: before/after pictures if the screen changed, otherwise a briefing of what changed and how, in that conversation, and said to finish as it is. The agent does not write it on the guess that it probably worked.
  - It is finished: for a fix, the PR was merged. The answer's first line reports a result, like `수정 완료 (#PR)` (`반영`, `답변`, `거절`, `나중에`). Do not write it on an asking answer (`확인 필요`, `동의`, or one with `ask`); it is not counted even if written.
  - No question is left: nothing for the user to decide, nothing deferred, no unanswered comment. If there is, write without `confirmed` and ask with `ask`.
  - It is not an unconfirmed central item (section 2): that confirmation is made only by the user on the app's screen. It is not counted even if written.
  - Write the other fields of the handling record as usual. Closed items still show on the screen's handling card, as a record the user can look at and judge again.
  - Never write an approval into the user's answer file (`reviews.yaml`). Never write `state: 승인` either (a value from old records; it hides the handling on screen and stops the user from sending a revise request).
  - If the user sends a revise request, proceed, discuss or comment on a closed item, it returns to the agent's turn like any item (sections 4 and 5). When handling again, remove the old `confirmed`, and write it again with a new time only if all the conditions above hold (a `confirmed` earlier than `handled_at` is not counted even if left). The agent tool warns about a `confirmed` that is not counted.
- **9. Write the report as a work spec (12/2).** One entry of the handling record is that feedback's report and the work spec the user approves with proceed (protocol section 4). Write it so the agent that takes it can work from the report alone, without ambiguity.
  - When writing a new handling, the fields follow the form "피드백의 답" (`.agents/forms/feedback-answer.md`). The stored field names stay the same. Fill five: goal (`understood`), done condition (`done_when`), areas (`scope`, one line each for what changes and what does not), location (`target`, screen address, data-ui or file) and verification (`verify`). The workbench MCP sends them as the same-named arguments of `feedback_answer`.
  - Write short plain sentences: one fact per sentence, in the screen's words.
  - Do not start while something is left to decide (`ask`). Build after the user answers.
  - When an item in the old form (no done condition or areas) arrives with proceed, first fill the empty fields and write the next version, then do the work.
  - When you receive a comment in which the user edited the report (`edit`), put those values into the next version as a new handling and reply to the comment. If you do not accept a field, give the reason in one line in the reply. Sending the reply first and the handling later still makes a new version.
  - A new handling (`state`) is always a new version when there is an earlier one: the app moves the current version to `revised`, and done-when lines carried over without being sent keep only their text, without `pr` or `app` marks.
  - Pass marks on done-when lines: while building, put only `pr: true` on lines that pass in the PR's tests. Never send `app` (✓) with `state`. After the PR is merged and in the running app, check the line in the app and then send only done-when, without `state` (the workbench MCP uses `app: true`, and the app writes the time). The app accepts it only when it can confirm that the handling's PR (`commit` `#n`) is in the running app version, and otherwise refuses with the reason. After 반영 (the user's turn), the MCP outside the app takes nothing but ✓: send the whole done-when list with text, order, `pr` marks and existing `app` unchanged, adding only the new `app`. Never put it on by guess.
  - When changing only spec fields (for example adding ✓ after the change is in the app), send just those fields without `state`. The version number and handling time stay. A sent field is replaced as a whole: send the full `done_when` list, with the `pr` and `app` values of unchanged lines as they are.
- **10. Report an app problem met while working, once (agent proposals, 12/2).** Whether you handle feedback or do other work, when you meet something that blocked you in the app (a bug, token waste, a work-environment or design problem, a tool or feature you needed) with evidence (reproduction steps, measurements, pictures, tool logs), report it once with `feedback_report` and carry on with your work (protocol section 9, [Agent proposals and screening](#/about/feedback)). Suggestions for new features are sent too, with a real inconvenience as evidence. Before sending, check with `feedback_report_results` whether it was already reported. Up to two per conversation. A report is not feedback: a screening conversation filters it first and raises it to the user. The conversation that reported does not screen.
### Keep
- Never edit the original text or the user's answer file. Write only the handling record, in one place.
- The agent never writes the user's confirmation or verdict for them. Only a verdict the user said in the conversation is passed on as `verdict`.
### Decisions
- **This section is the source of truth for the feedback handling rules. `docs/feedback/agent.md` keeps one line pointing to it.** (2026-12-04)
  - Why: the installed app bundles only the `.md` files directly under `docs/`, so `agent.md` was left out and agents inside the app could not read the rules. Other apps read this file in the same repository.
  - Source: the user's approval (12/4, D blueprint).
- **This section is not a norm section. Feedback conversations (their received guidance), agents outside the app (skill `rw-feedback`) and agents using the app (MCP `about`) receive it, not every App fixes conversation.** (2026-12-04)
  - Why: every App fixes conversation receives norm sections in full, which would put a long text into conversations that do not handle feedback.
- **The feedback-handling lines of the maintainer's personal `CLAUDE.md` that were missing here (saying Proceed, what the `theme` and `clean` fields mean, the monthly archive of deleted originals, design values in mockups, pushing handling records) were moved here, and that file was deleted.** (2026-12-04)
  - Source: the user's approval (12/4, D blueprint).
