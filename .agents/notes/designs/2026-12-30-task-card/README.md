# 작업 카드 시안 (2026-12-30)

작업 탭의 카드와 작업 화면 머리의 시안이다. 앱 코드에는 아직 없고, **사용자가 아직 정하지 않았다.** 관련 명세는 156, 앞선 시안은 PR [#2240](https://github.com/emergence-project/emergence-workbench/pull/2240)이다.

- 보는 법: 이 폴더의 [`index.html`](index.html)을 브라우저로 연다. 「지금 · 시안」을 눌러 견준다.
- 그림 만든 법: #2240의 브랜치(`claude/project-thread-nyza94-mock`)에 `prototype.patch`를 얹고 `SHOTS_ONLY=mock-tasks,mock-task,mock-long pnpm shots`로 찍었다. 「가」는 `TaskNotes.tsx`만 `8120baac`의 것으로 되돌려 찍었다.
- 바꾸는 앞선 결정: 명세 102의 정한 것 21 ①(카드는 문서 본문의 앞부분을 미리보기로 보인다, 저장 칸 없음, 12/18). 거기 적힌 「다시 볼 때」는 「미리보기가 1절 머리 글만 보여 카드마다 같아 보일 때」이고, 지금 카드가 그렇다.
- #2240에서 고친 것과 앱으로 만들 때 필요한 것은 `index.html`의 4 · 5에 있다.
