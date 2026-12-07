import { c } from '../code'
import type { AboutSection } from '../types'

// 소개 › design › 화면 규칙. 한국어(ko)와 영어(en)는 같은 모양으로 함께 고치고, prs(이 절을 고친 PR)는 ko에만 적는다.

export const ko: AboutSection = {
  title: '화면 규칙',
  items: [
    { text: <><b>고정된 것은 늘 같은 자리.</b> 탭의 닫기 ×, 머리줄, 입력란처럼 늘 있는 것은 내용 길이와 상관없이 같은 자리에 둡니다(10/8).</> },
    { text: <><b>버튼은 다루는 대상 옆에.</b> 항목의 수정 · 삭제는 항목 오른쪽 위, 여닫는 버튼은 여닫는 패널 쪽에 둡니다.</> },
    { text: <><b>버튼 하나에 동작 하나.</b> "고쳐서 승인"처럼 두 동작을 잇는 버튼은 두지 않고, 고치기와 승인을 따로 둡니다(10/27).</> },
    { text: <><b>고를 것이 넷 이상이면 고르기 상자.</b> 셋 이하면 버튼 묶음(세그먼트)으로 두어, 머리줄에 버튼이 늘어 어지럽지 않게 합니다(10/30). 예외는 쓸 때마다 고르는 값입니다: 크게 보기와 폰에서 피드백 답의 종류(피드백 화면에서는 작은 알약의 메뉴), 논문 첫 화면의 찾는 곳(모두 · 라이브러리 · Google Drive · 인터넷)은 넷이어도 같은 세그먼트 모양의 버튼 묶음으로 둡니다(11/29). 기록의 종류도 10/31부터 버튼 줄이었지만, 11/29부터는 넓은 기록 화면도 오른쪽 기록 패널처럼 필터 메뉴 안의 체크 항목입니다.</> },
    { text: <><b>고르기 상자는 한 모양.</b> 얇은 실선 네모이고 높이만 자리에 따라 머리줄 22px · 정보 패널과 설정 28px입니다. 점선은 고르기 상자에 쓰지 않고 만들기 · 놓는 곳(＋ 카드)에만 씁니다(11/29).</> },
    { text: <><b>설정은 줄 카드와 스위치.</b> 설정의 절은 모두 줄 카드 하나이고 줄마다 「이름 + 한 줄 설명 + 오른쪽 값」입니다. 누르면 바로 적용되는 켬 · 끔은 모두 스위치이고, 「저장」을 눌러야 적용되는 창 안의 켬 · 끔만 체크 상자입니다. 긴 설명은 설정 대신 소개 › 설정에 둡니다(11/29).</> },
    { text: <><b>여러 줄 입력란의 목록 쓰기는 하나.</b> 기록 · 답 · 피드백 · 코멘트 · 메모 · 맡긴 일 · 흐름 · 에이전트 대화처럼 글을 적는 여러 줄 입력란은 모두 같습니다. 줄 맨 앞에서 {c('- ')} · {c('* ')}를 치면 글머리 •로 보이고, • · {c('1. ')} 줄에서 {c('Enter')}는 다음 항목(번호는 하나 늘림), 빈 항목에서 {c('Enter')}는 목록 끝(들여쓴 항목이면 내어쓰기), {c('⇥')} · {c('⇧⇥')}는 들여쓰기 · 내어쓰기입니다. 저장하거나 보내는 글은 마크다운 {c('- ')}이고, 저장된 글을 고치려고 열거나 적던 글을 되살릴 때도 줄 맨 앞의 {c('- ')}는 •로 보여 이어 쓰는 항목도 •입니다(12/1 피드백 「- 가 바뀌지 않고 아랫줄에 반복」). 한글을 조합하는 중에는 바꾸지 않습니다. 이름 · 제목 · 검색 같은 한 줄 입력과 노트 · 원고 편집기, 원문(LaTeX · 규칙) 입력란은 빼고, 「한 줄에 하나」인 입력란(참고 자료 · 근거)도 뺍니다(12/1).</> },
    { text: <><b>메뉴는 창 안에.</b> ⋯ · 필터 · 고르기 메뉴는 버튼 끝에 맞춰 열되, 연 뒤 메뉴 크기를 재어 창 끝을 넘으면 안으로 밀고, 아래에 자리가 없으면 위로 열고, 둘 다 모자라면 메뉴 안에서 굴립니다. 이름이 긴 프로젝트가 든 에이전트 사이드바 머리줄의 ⋯ 메뉴가 창 왼쪽 밖으로 나가 보이지 않던 것을 고친 것입니다(12/2).</> },
    { text: <><b>단축키는 툴팁에.</b> 버튼 글자는 「저장」 · 「취소」처럼 하는 일만 적고, ⌘↵ · Esc 같은 단축키는 가리키면 나오는 툴팁에 적습니다. 수정 창도 같습니다(11/29).</> },
    { text: <><b>바꾼 화면은 세 크기로 본다.</b> 화면을 바꾸면 1200×735 · 1440×900 · 다크로 보고, {c('docs/design-system.md')} 8절 체크리스트로 점검합니다. 화면의 정본은 main에서 찍은 {c('pnpm shots')} 그림이고, 사용자에게는 전후 그림으로 보입니다.</> },
    { text: <>가운데 화면의 머리줄은 왼쪽 대상 · 가운데 보기 · 오른쪽 행동입니다. 높이는 사이드바 머리줄 · 탭 바와 같은 36px이고 단추는 28px입니다. 노트 머리줄도 같습니다(11/30). 노트 저장 상태는 오른쪽 행동 바로 왼쪽에 둡니다. 프로젝트 작업 패널은 설명이 길어져도 맨 위에서 시작합니다.</> },
    { text: <>Markdown 노트는 읽기가 기본이고 연필로 고칩니다. LaTeX 원문 편집기는 늘 열려 있습니다. 여러 값을 고치는 프로젝트·주제는 같은 모양의 창을 씁니다. 자세한 배치와 좁은 폭의 규칙은 {c('docs/design-system.md')} 6절에 있습니다.</> },
  ],
}

export const en: AboutSection = {
  title: 'Screen rules',
  items: [
    { text: <><b>Fixed things stay in the same place.</b> Things that are always there, such as a tab's close ×, header rows and input boxes, keep their place whatever the content length (10/8).</> },
    { text: <><b>Buttons sit next to what they act on.</b> An item's Edit and Delete sit at its top right, and a button that opens or closes a side panel sits on that panel's side.</> },
    { text: <><b>One action per button.</b> No button chains two actions, like "Edit and approve"; editing and approving are separate (10/27).</> },
    { text: <><b>Four or more choices go in a select box.</b> Three or fewer stay a button group (segmented), so header rows do not fill up with buttons (10/30). The exceptions are values the user picks every time they use them: the feedback reply kinds in the enlarged viewer and on the phone (on the feedback screen they are a menu on a small pill), and where to search on the paper home (All · Library · Google Drive · Internet) stay a button group of the same segmented shape even with four (11/29). Record kinds were a button row from 10/31 too, but since 11/29 the wide Records screen also keeps them as check items in the filter menu, like the right Records panel.</> },
    { text: <><b>One shape for select boxes.</b> A thin solid box whose height depends only on the place: 22px in header rows, 28px in the info panel and settings. Dashed borders are not used for select boxes, only for create and drop places (＋ cards) (11/29).</> },
    { text: <><b>Settings are row cards and switches.</b> Every Settings section is one row card, and each row is a name with a one-line description and its value on the right. Every on/off that applies when the user presses it is a switch; only on/offs inside a dialog the user confirms with Save are check boxes. Long explanations go to About › Settings instead of Settings (11/29).</> },
    { text: <><b>One way to write lists in multi-line inputs.</b> Every multi-line input where the user writes text works the same: records, replies, feedback, comments, memos, work tasks, flows and agent conversations. A leading {c('- ')} or {c('* ')} shows as a bullet •; on a • or {c('1. ')} line {c('Enter')} starts the next item (numbers go up by one), {c('Enter')} on an empty item ends the list (or outdents an indented one), and {c('⇥')} · {c('⇧⇥')} indent and outdent. Saved or sent text uses the Markdown {c('- ')}; saved text opened for editing and restored drafts also show a leading {c('- ')} as •, so new items continue with • too. Nothing changes while Korean input is composing. One-line inputs (names, titles, search), the note and manuscript editors, source inputs (LaTeX, rules) and one-per-line input boxes (references, evidence) are left out (12/1).</> },
    { text: <><b>Menus stay inside the window.</b> ⋯, filter and pick menus open aligned to their button; once open, the menu is measured and pushed back inside if it would cross a window edge, opens upward when there is no room below, and scrolls inside itself when neither side has room. This fixed the Agents sidebar header ⋯ menu, which went off the left edge of the window when a project had a long name (12/2).</> },
    { text: <><b>Shortcuts go in tooltips.</b> Button text says only what it does, like "Save" or "Cancel"; shortcuts such as ⌘↵ or Esc are in the tooltip the user sees on hover. Edit dialogs too (11/29).</> },
    { text: <><b>Changed screens are seen at three sizes.</b> A changed screen is looked at in 1200×735, 1440×900 and dark mode, and checked against the checklist in section 8 of {c('docs/design-system.md')}. The source of truth for screens is the {c('pnpm shots')} images taken on main, and the user is shown before and after images.</> },
    { text: <>The middle screen's header row is target on the left · view in the middle · actions on the right. It is 36px tall, like the sidebar header rows and the tab bar, and its buttons are 28px. The note header row is the same (11/30). A note's save status sits just left of the actions on the right. The project work panel starts at the top even when the description gets long.</> },
    { text: <>Markdown notes read by default and are edited with the pencil. The LaTeX source editor is always open. Projects and topics, which edit several values, use dialogs of the same shape. Detailed layout and narrow-width rules are in section 6 of {c('docs/design-system.md')}.</> },
  ],
}
