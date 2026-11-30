import type { AboutSection } from '../types'
import { c } from '../code'

// 소개 › design › 값과 부품. 한국어(ko)와 영어(en)는 같은 모양으로 함께 고치고, prs(이 절을 고친 PR)는 ko에만 적는다.

export const ko: AboutSection = {
  title: '값과 부품', prs: [134, 135, 136, 139, 158, 323],
  items: [
    { text: <>원칙 여섯(위계, 일관성, 구조는 드러나지 않게, 기초 토큰 먼저, 한 가족, 조금씩 다듬기)을 Apple·Linear·Atlassian에서 가져왔습니다.</> },
    { text: <><b>글 역할</b>(11/30): 글은 크기 · 굵기 · 색을 따로 고르지 않고 역할 일곱 가운데 하나를 씁니다. 화면 제목(xl 제목) · 절 제목(lg 제목) · 칸 절 제목(sm 강조, 사이드바 · 패널 · 카드의 절) · 묶음 이름(xs 강조 옅게) · 본문(md 보통) · 보조 글(xs 보통 옅게) · 제목 옆 수(제목 크기 보통 옅게). 값은 {c('tokens.css')}의 {c('--t-*')} 한 곳에 있어, 바꾸면 앱 전체가 함께 바뀝니다. 같은 사이드바 절 제목이 화면마다 다섯 모양이던 것을 이렇게 모았고, 지금은 사이드바 · 패널의 절 제목부터 옮겼습니다(가운데 화면은 다음 차례). 설정의 「글자 크기」 하나가 일곱을 함께 키우고, 역할마다 고르기는 소개 › 앞으로에 있습니다.</> },
    { text: <>색·글자 크기·굵기·모서리·간격은 정해진 단계(토큰)에서만 고르고, 어기면 테스트가 실패합니다. 무채색이 기본이고 색은 상태에만, 텍스트 버튼·링크도 무채색입니다.</> },
    { text: <>상태는 색 점과 짧은 이름으로 보입니다: 파랑 진행 · 주황 멈춤 · 회색 고리 폐기 · 청록 해결. 사용자 차례는 주황, 에이전트 차례는 회색, 아직 열어 보지 않은 새것은 파란 점, 답할 것은 아니지만 알아 둘 것(오래됨 · 다름 · 경고)은 노랑입니다(11/27). 뜻이 있는 색은 여섯(파랑 · 주황 · 회색 · 청록 · 노랑 · 빨강)까지만 둡니다. 강조 색은 주 버튼과 선택 표시에만 씁니다. 프로젝트 · 에이전트를 가르는 색과 하이라이트 색은 뜻이 아니라 구분이라 이 제한 밖입니다.</> },
    { text: <>옅은 글자(날짜·종류·빈 상태)는 흰 바탕 · 움푹한 칸 위에서 명암비 4.5:1(WCAG AA)을 넘는 회색이고(고른 줄 위는 라이트 4.7:1 · 다크 4.4:1), 편집기 주석도 같은 회색입니다. 해결의 청록도 흰 글자와 4.5:1을 넘게 진하게 했습니다. 버튼 높이는 입력란과 같고 글자 배율을 따르며, 메뉴·창·툴팁의 겹침 순서도 정해진 단계에서 고릅니다.</> },
    { text: <>여러 화면이 같이 쓰는 부품(작은 버튼 · 작은 아이콘 버튼 · 메뉴 · 툴팁 · 빈 상태 · 카드 · 점선 만들기 카드 · 사용자 차례의 주황 알약과 점)은 한 곳에서 정합니다. 빈 상태는 어느 화면에서나 상자 없는 옅은 한 줄이고, "＋ 만들기 · 추가" 점선 카드는 어디서나 같은 굵기의 점선입니다. 버튼 이름 · 단축키 툴팁도 어디서나 같은 모양으로 아래(레일은 옆)에 뜹니다.</> },
  ],
}

export const en: AboutSection = {
  title: 'Values and components',
  items: [
    { text: <>Six principles (hierarchy, consistency, structure that does not draw attention, foundation tokens first, one family, refine bit by bit) taken from Apple, Linear and Atlassian.</> },
    { text: <><b>Text roles</b> (11/30): text does not pick size, weight and color separately but uses one of seven roles. Page title (xl title) · section title (lg title) · panel section title (sm strong; sections in sidebars, panels and cards) · group name (xs strong, dimmed) · body (md normal) · secondary (xs normal, faint) · count beside a title (title size, normal, faint). The values live in one place, {c('--t-*')} in {c('tokens.css')}, so changing one changes the whole app. The same sidebar section title used to look five ways on different screens; sidebar and panel section titles moved first (the center screens come next). The single Text size setting scales all seven; picking a size per role is listed in About › What comes next.</> },
    { text: <>Color, text size, weight, corner radius and spacing are chosen only from fixed steps (tokens), and breaking this fails a test. Neutral is the default and color is only for status; text buttons and links are neutral too.</> },
    { text: <>Status shows as a colored dot and a short name: blue In progress · orange Blocked · gray ring Dropped · teal Solved. Your turn is orange, the agent's turn is gray, new things you have not opened get a blue dot, and things worth knowing but not for you to answer (stale, different, warnings) are amber (11/27). Colors that carry a meaning stay at six at most (blue, orange, gray, teal, amber, red). The accent color is used only for the primary button and for selection. Colors that tell projects or agents apart and highlighter colors are markers, not meanings, so they sit outside this limit.</> },
    { text: <>Faint text (dates, kinds, empty states) is a gray with at least 4.5:1 contrast (WCAG AA) on white and on sunken cells (on selected rows 4.7:1 light, 4.4:1 dark), and editor comments use the same gray. The teal for Solved is dark enough for white text at 4.5:1. Buttons are as tall as inputs and follow the text scale, and menus, dialogs and tooltips stack in fixed steps.</> },
    { text: <>Parts that several screens share (small buttons, small icon buttons, menus, tooltips, empty states, cards, dashed create cards, the orange your-turn pill and dot) are defined in one place. An empty state is one faint line without a box on every screen, and the dashed "＋ Create / Add" card has the same dashed border everywhere. Tooltips with a button's name or shortcut look the same everywhere and appear below (beside, on the rail).</> },
  ],
}
