# 화면 파일에 숨은 공용 모양 (2026-12-13)

사용자 12/13 20:45 「이와 비슷한 실수가 있다면 일단 찾아두고, 점진적으로 수정해 가자」.

**계기.** 답할 카드 묶음의 「‹ 1 / 3 ›」 넘기기가 `AgentAskDock.tsx` 안에만 있어 `parts/`에도 부품 견본에도 없었다. 질문 카드를 넘기게 만들 때 그것을 찾지 못하고 새 단계 줄을 만들었다(#1277에서 `CardPager`로 꺼내 고침). `parts.test.ts`는 「부품이 있는데 클래스를 직접 쓴 것」만 잡고, 「부품이 되어야 하는데 화면 안에 있는 것」은 보지 못한다.

**찾은 방법.** `apps/web/src`의 `.tsx`와 `.css`를 읽는 짧은 스크립트(이 노트 끝). 세 가지를 셌다: 같은 이름 컴포넌트가 두 파일에 따로 있는 것, 화면 파일이 내보낸 컴포넌트를 다른 화면 셋 이상이 쓰는 것, 화면 스타일 파일에 정의한 클래스를 화면 셋 이상이 직접 쓰는 것. 수는 12/13 main(#1276 뒤) 기준이다.

## 고칠 것 (위에서부터 점진적으로)

### 1. 같은 것을 두 번 만든 것 (겉모습이 같아야 하는데 따로 있음)
- [x] `Switch`: `FeatureSettings.tsx`가 따로 만들던 것을 `parts/SetRow.tsx`의 `Switch`로 (12/13, 화면 그대로: 전후 그림 같음).
- [x] `MoreMenu`: `AgentEditsPage.tsx`가 손으로 짠 ⋯ 메뉴를 `parts/MoreMenu.tsx`로 (12/13). 메뉴 폭 · 아이콘 색이 다른 메뉴와 같아졌다. 되돌리기의 설명을 지키려고 `MoreItem.tip`(가리키면 보이는 설명)을 더했다.
- 읽어 보니 이름만 같고 다른 것 (12/13, 헷갈리지 않게 이름만 바꿈):
  - `CopyButton`: 대화의 복사 아이콘(`AgentChatParts.tsx`)과 설정의 「명령 복사」 단추(`SetupChecklist.tsx` → `CopyCommandButton`). 복사하는 방법(클립보드 · 알림)은 둘이 다르게 쓴다.
  - `SideTabs`: 왼쪽 사이드바 머리줄(`SectionToc.tsx`)과 오른쪽 사이드바 아이콘 줄(`WorkAside.tsx` → `RightSideTabs`). 두 머리줄을 한 부품으로 모을지는 3의 「사이드바 머리줄」에서 본다.
  - `Sheet`: 폰의 아래 판(`phone/Sheet.tsx`)과 작업물 글 미리 보기(`OutputPreview.tsx` → `TextSheet`).
  - `PaperCard`: 논문 카드(`PapersPage.tsx`)와 원고 카드(`Topics.tsx` → `ManuscriptCard`).
- 남은 것(먼저 읽고 판단): `Row`(5곳) · `Group`(3) · `Changes`(3) · `Who` · `Talk` · `Legend` · `Preview` · `Head` · `Dot` · `Counts` · `RepoRow` · `ProjectRow` · `Section`.

### 2. 공용 부품인데 화면 파일에 있는 것 (parts/로 옮기고 견본에 줄을 더함)
- [x] `ListArea` (쓰는 곳 22): 여러 줄 입력란을 `parts/ListArea.tsx`로 옮기고 부품 견본에 줄을 더했다 (12/13).
- [x] 입력란 묶음 다섯 (12/13 분석): 같은 일을 다섯 번 짠 것이 아니라 층이다. ⌘↵ 받기(`SendArea` · `SendBox`) → 여러 줄 글(`ListArea`) → 보내는 상자(`ComposeBox`, 에이전트 대화 입력란과 같은 `.ac-composer-sm`) → 화면 쪽 쓰임(`Compose` 피드백 답, `Composer` 에이전트 대화: 모델 · 첨부 · 권한까지 맡아 부품이 아니다). 합치지 않고, 여러 화면이 쓰는 `SendArea.tsx`와 `Conversation.tsx`(`SayCard` · `ComposeBox`)만 `parts/`로 옮겨 견본에 「보내는 입력란」 줄을 더했다.
- [x] `DocCard` · `CardImage`는 그대로 둔다 (12/13): 그림 · PDF 미리 보기를 스스로 받아 오는 화면 쪽 카드이고, 모양은 이미 `Card` 부품을 쓴다. `SideResize`는 화면 틀(`sideWidth.tsx`)의 것, `Avatar`는 사람 확장(`network/`)의 것이라 그대로.
- [x] 카드 글: `cardParts.tsx`(설명 두세 줄 · 태그 한 줄 · 별 · 수식 글)를 `parts/cardParts.tsx`로 옮겼다 (12/13). `TitleText`(이름의 $…$를 수식으로)와 `CardTitle`(글자만)은 하는 일이 달라 그대로 둔다. 수식이 든 노트 이름이 `CardTitle`로 그려지는 곳이 있는지는 따로 본다.
- [ ] `AskFrame`(`AgentChatItems.tsx`): 답할 카드 다섯(허락 · 계획 · 시안 · 질문 · 피드백)의 틀.

### 3. 클래스만 있고 부품이 없는 것 (화면마다 손으로 짠다)
- [~] 설정 줄: `set-rows` 24곳 · `set-row` 14곳이 클래스를 직접 쓴다(`SetRow` 부품이 있는데도). `set-name` · `set-desc` · `set-h3`도 같다. 일부 규칙은 `feedback-agent.css`에 있다.
  - 12/13: 「이름 + 설명 + 값」 모양이 그대로인 19곳을 `SetRow`로 바꿨다(설정 화면 45장 바이트 같음). `ui`는 선택으로 했다(부위 이름이 없던 줄). 남은 15곳은 모양이 다르다: 이름 칸 없이 글만(백업 · 폰 주소 · 업데이트 내용), 이름 칸에 `style`(업데이트 파일 · 피드백), `ref`(구글 캘린더), 파일 줄(PDF 폴더), 기능 줄. 억지로 맞추지 않고 하나씩 본다.
- [ ] 사이드바 머리줄: `rs-head` · `rs-name-t`(`frame.css`) 8곳.
- [x] 띠 (12/13): `parts/Banner.tsx`를 만들어 손으로 짠 `.banner` 41곳을 모두 바꿨다. 오류 띠(danger) 가운데 `role="alert"`가 있는 곳과 없는 곳이 섞여 있던 것을 부품이 늘 붙이게 했고, 「닫기」를 손으로 붙이던 4곳은 `onClose`로. `parts.test.ts`가 `.banner`를 직접 쓰면 막는다. `styles/parts/banner.css`는 이름과 달리 알림 종 아래의 알림 배너다.
- [~] 창: `dialog` 15곳 · `overlay` 6곳 · `field` 25곳 · `error-text` 72곳(`dialogs.css`). `Dialog` 부품이 있는데도 직접 짠 창이 있다.
  - 12/13: 카드 창 둘(`CardEditDialog` · `CardImagePicker`)이 따로 짠 초점 처리(Tab 돌기 · 닫으면 연 곳으로 돌아가기)를 `parts/dialogFocus.ts`로 모으고, 기본 `Dialog`에도 넣었다(전에는 없었다). 창을 열 때 첫 칸으로 초점을 옮기는 것은 기본 창에 아직 넣지 않았다(화면 그림에 초점 테두리가 생겨 따로 본다). 남은 창 모양(검색 · 내보내기 · 그림 모음)은 생김이 달라 그대로.
- [ ] 머리: `pane-head` 19곳 · `sec-head` 15곳.
- [ ] 카드 조각: `kcard-title` 17곳(`cards.css`) · `kcard-top` 8곳(`agent-chats.css`)이 카드 부품 CSS(`styles/parts/card.css`) 밖에 있다.
- 늘 쓰는 글 꾸밈(`muted` · `mono` · `sr-only` · `hidden` · `a`)은 기본 스타일로 두고 고치지 않는다.

## 순서와 방법
- 1 → 2 → 3 순서로, 한 번에 한 묶음씩 한 PR로 묶는다(사용자 11/27 PR 묶기).
- 겉모습이 바뀌면 안 되는 정리다. 고치기 전후 `pnpm shots` 그림을 `cmp`로 견준다. 모양이 달랐던 둘을 하나로 모으면 겉모습이 바뀌므로 전/후 그림을 보이고 사용자가 고른다.
- 새로 생기지 않게: 이 스크립트를 `pnpm test`의 경고로 넣는다(`scripts/ci/`라 고위험, 사용자가 합친다). 처음에는 막지 않고 수만 알린다.

## 스크립트
```js
// node scan.mjs apps/web/src
import fs from 'node:fs'; import path from 'node:path'
const root = process.argv[2]
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => { const p = path.join(d, e.name); return e.isDirectory() ? walk(p) : [p] })
const tsx = walk(root).filter((f) => /\.tsx$/.test(f) && !/\.test\./.test(f))
for (const f of tsx) {
  if (f.includes('/parts/')) continue
  for (const m of fs.readFileSync(f, 'utf8').matchAll(/export function ([A-Z]\w+)\s*\(/g)) {
    const users = tsx.filter((g) => g !== f && new RegExp(`<${m[1]}[\\s/>]`).test(fs.readFileSync(g, 'utf8')))
    if (users.length >= 3) console.log(users.length, m[1], path.relative(root, f))
  }
}
// 같은 이름: grep -rhoE "^(export )?function [A-Z]\w+" --include=*.tsx apps/web/src | sort | uniq -c | awk '$1>1'
```
