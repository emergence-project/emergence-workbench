import { c } from '../code'
import type { AboutSection } from '../types'

// 소개 › knowledge › 라이브러리 첫 화면 (지식 · 논문 · 그림). 한국어(ko)와 영어(en)는 같은 모양으로 함께 고치고, prs(이 절을 고친 PR)는 ko에만 적는다.

export const ko: AboutSection = {
  title: '라이브러리 첫 화면 (지식 · 논문 · 그림)', prs: [81, 158, 197, 409],
  items: [
    { text: <>지식과 그림은 같은 틀의 첫 화면입니다: <b>최근</b>(맨 앞에 만들기 · 추가 카드), <b>점검</b>(사용자가 볼 것, 주황 점), <b>통계</b>(누르면 그 항목들의 목록), 오른쪽 <b>라이브러리 정보</b>(저장 위치와 Git · 클라우드 상태, ⌥⌘\로 여닫기). 섹션 제목은 소제목 크기입니다. 논문 첫 화면은 점검 · 통계 없이 찾기 칸 · 최근 확인한 논문 · 추천 논문 · 라이브러리 정보만 둡니다(소개 › 참고 자료와 논문 읽기 › 논문 라이브러리).</> },
    { text: <>지식의 <b>최근 노트</b>는 문서 카드입니다(11/30 피드백 「노트/문서/논문 카드 디자인 통일」): 위에는 개념노트를 열었을 때의 모습(제목 크기 · 목록 · 조판된 수식, 공유 기호 파일의 정의로)이 줄어서 옅게 보이고(11/30 피드백 「텍스트가 아니라 렌더링 된 모습으로」), 아래에는 제목과 분류의 마지막 이름 · 「오늘 고침」 같은 때가 한 줄씩 있습니다. 연 것과 고친 것을 합쳐 최근 것부터 8장이고, 미리보기는 카드가 화면에 들어올 때 읽습니다. 프로젝트의 노트 카드와 논문 첫 화면의 최근 확인한 논문도 같은 카드입니다.</> },
    { text: <>지식의 점검은 연구가 쓰는 노트(프로젝트 노트 · 원고가 링크한 개념노트와 그 전제 한 단계) 가운데 확인 전 · 확인 뒤 변경사항, 그리고 에이전트가 쓴 초안입니다. 에이전트가 개념노트를 고쳤거나 내가 쓴 문단에 제안을 남겼으면 「수정 검토」 줄이 그 수(고친 노트 + 승인 · 거절을 기다리는 제안, 12/1)와 함께 보이고, 누르면 지식의 수정 검토가 열립니다. "＋ 개념노트 만들기"는 직접 쓰기와 에이전트에게 초안 맡기기 중에서 고릅니다. 초안을 맡기면 그 개념노트 기록에 확인할 할 일 하나와, 처음 막힌 곳 · 에이전트가 남긴 확인할 점을 담은 메모 하나가 남습니다.</> },
    { text: <>지식 첫 화면 맨 위에는 논문 첫 화면과 같은 찾기 칸이 있습니다(11/9). 글을 쓰면 아래에 <b>개념노트</b>(이름 · 다른 이름이 맞는 노트, 이름이 같으면 먼저)와 <b>본문</b>(낱말이 모두 든 줄)이 묶여 뜨고, 엔터는 첫 노트를 엽니다. 「/」를 누르면 이 칸으로 옵니다.</> },
    { text: <>지식 목록은 색인에서 50개씩 정렬하고 거르는 표입니다. 사이드바 맨 위에는 「지식 라이브러리」 · 「목록」 · 「지도」 · 「공부」 줄이 있고, 그 아래가 분류 나무입니다. 분류를 고르면 오른쪽에 분류 정보(이름 수정 · 하위 분류 추가 · 개념노트 수 · 하위 분류)가, 목록 표 아래에 「이 분류의 논문 n · 그림 n」이 보입니다.</> },
    { text: <>분류는 공유 라이브러리의 {c('subjects.yaml')} 나무(3단계까지)이고, 개념노트 · 그림 · 논문은 머리말이나 목록에 {c('subjects:')} ID를 1–3개 적습니다. 분류를 바꿔도 노트 본문 바이트는 그대로입니다.</> },
    { text: <>그림 첫 화면의 점검은 그림으로 못 바꾼 tikz입니다. 표 · 카드 목록은 사이드바 "목록"에 있습니다. 함께 쓰는 그림은 공유 라이브러리 {c('figures/')}, 한 프로젝트 것은 그 저장소 {c('workbench/figures/')}에 두고 노트에서 {c('![[이름]]')}이나 그림 문단 {c('![캡션](이름)')}으로 넣습니다.</> },
  ],
}

export const en: AboutSection = {
  title: 'Library home (Knowledge · Papers · Figures)',
  items: [
    { text: <>Knowledge and Figures share the same home layout: <b>Recent</b> (with a create/add card first), <b>Check</b> (things for you to look at, orange dot), <b>Stats</b> (click to list those items), and on the right <b>Library info</b> (storage location and Git and cloud status; toggle with ⌥⌘\). Section headings use the subheading size. The Papers home has no check or stats: only the search box, recently checked papers, recommended papers and library info (About › Reference materials and reading papers › Paper library).</> },
    { text: <>The Knowledge <b>Recent notes</b> are document cards (11/30 feedback "one card design for notes, documents and papers"): the top shows a small, faint picture of the concept note as it looks when opened (heading sizes, lists, typeset math with the shared symbols file; 11/30 feedback "the rendered look, not the text"), and the bottom has the title and the last subject name · a time such as "Edited today", one line each. Opened and edited notes are merged, newest first, eight cards; a preview is read when its card comes on screen. Project note cards and the Papers home's recently checked papers use the same card.</> },
    { text: <>The Knowledge check lists notes your research uses (concept notes linked from project notes or manuscripts, plus one level of their prerequisites) that are not reviewed yet or changed since review, and drafts written by an agent. When an agent has edited concept notes or left suggestions on paragraphs you wrote, an "Edits to review" row shows their count (edited notes plus suggestions waiting for Approve or Reject, 12/1) and opens the Knowledge edit review. "＋ New concept note" lets you choose between writing it yourself and delegating a draft to an agent. A delegated draft leaves, in that concept note's records, one to-do to check it and one memo with where you got stuck and what the agent asks you to check.</> },
    { text: <>The top of the Knowledge home has the same search box as the Papers home (11/9). Typing shows <b>Concept notes</b> (notes whose name or alias matches, exact names first) and <b>In the text</b> (lines containing every word) below it, and Enter opens the first note. Press / to jump to the box.</> },
    { text: <>The Knowledge list is a table sorted and filtered from the index, 50 at a time. The top of the sidebar has the "Knowledge library", "List", "Map" and "Study" rows, and the subject tree is below them. Choosing a subject shows its info on the right (rename · add child subject · concept note count · child subjects), and "In this subject: Papers n · Figures n" under the list table.</> },
    { text: <>Subjects are the tree in the shared library's {c('subjects.yaml')} (up to three levels), and concept notes, figures and papers write 1 to 3 {c('subjects:')} IDs in their front matter or list. Changing subjects leaves the note body bytes unchanged.</> },
    { text: <>The Figures home check is tikz that could not be turned into a figure. Table and card lists are under "List" in the sidebar. Shared figures go in the shared library's {c('figures/')}, a single project's in that repository's {c('workbench/figures/')}, and notes insert them with {c('![[name]]')} or a figure paragraph {c('![caption](name)')}.</> },
  ],
}
