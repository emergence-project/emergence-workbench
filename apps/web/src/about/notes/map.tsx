import type { AboutSection } from '../types'

// 소개 › notes › 지도. 한국어(ko)와 영어(en)는 같은 모양으로 함께 고치고, prs(이 절을 고친 PR)는 ko에만 적는다.

export const ko: AboutSection = {
  title: '지도',
  items: [
    { text: <>원고 화면의 "지도 보기"로 엽니다. 고른 진술이나 노트를 가운데 두는 초점 보기(진술이면 왼쪽에 기대는 것과 오른쪽에 쓰이는 곳, 노트면 왼쪽에 증명 대상과 오른쪽에 같은 진술 · 주제의 노트)와, 순서대로 어디까지 했는지 보는 목록입니다. 자유 배치 그래프는 증명 구조를 읽는 데 덜 도움이 되어 쓰지 않습니다.</> },
  ],
}

export const en: AboutSection = {
  title: 'Map',
  items: [
    { text: <>Open it with "View map" on the manuscript screen. There is a focus view, with the chosen statement or note in the middle (for a statement, what it relies on to the left and where it is used to the right; for a note, what it proves to the left and notes on the same statement or topic to the right), and a list that shows in order how far things have got. A free-layout graph helps less in reading proof structure, so it is not used.</> },
  ],
}
