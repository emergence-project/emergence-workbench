import type { AboutSection } from '../types'

// 소개 › network › 사람들. 한국어(ko)와 영어(en)는 같은 모양으로 함께 고치고, prs(이 절을 고친 PR)는 ko에만 적는다.

export const ko: AboutSection = {
  title: '사람들', prs: [242, 470],
  items: [
    { text: <>왼쪽 사이드바 맨 위는 라이브러리 사이드바처럼 전체 보기 줄 「모든 사람」이고(11/29), 그 바로 아래에 "나"(구글 계정과 같은 저자)가 따로 있어 누르면 내 연구 프로필 페이지(소속·이메일, 노트 저자 고르기)로 갑니다. 계정에서 구글에 연결하면 구글 계정의 이름 · 이메일 · 사진으로 나를 저자에 더해 여기에 연구자로 들어옵니다(이미 있는 저자면 빈 칸만 채우고, 소속은 내 페이지에서 적습니다). 그 아래 사람 목록이 있고, 즐겨찾기한 사람에는 ★가 붙습니다.</> },
    { text: <>첫 화면은 사람 카드입니다. 「사람들」 제목 오른쪽의 「모두 · 기관별 · 분야별」로 묶는 방식을 고르고, 처음은 「모두」(묶지 않음)입니다. 카드에는 이름 머리글자 동그라미(카드 틀의 왼쪽 미리보기 칸), 이름과 끝 자리 ☆(노트 저자 목록에서는 빼기 ×, 늘 보임), 소속(없으면 메모), 그 아래 주 분야 알약 태그가 보입니다(12/1 카드 통일: 가리키면 진한 테두리 + 그림자). 성별을 짐작하는 아이콘은 쓰지 않습니다.</> },
    { text: <>더한 사람 목록은 모든 컴퓨터가 함께 씁니다(11/20): 개인 저장소로 맞출 때마다 더 늦게 고친 컴퓨터의 목록을 따르므로, 한 맥에서 더하거나 지운 사람이 다른 맥에도 그대로 보입니다. 이 기능 전에 맥마다 따로 더해 둔 사람은 처음 맞출 때 합쳐집니다.</> },
    { text: <>사람 목록은 즐겨찾기(★)를 먼저, 그다음 가나다 순으로 놓습니다 (10/4 정함). 카드에는 주 분야 태그 하나와 나머지 수("+2", 가리키면 이름)만 보입니다.</> },
    { text: <>노트 참고 문헌에 두 편 이상 나오는 사람은 작은 추천 카드(이름, 편 수 · 최근 연도, 최근 논문 제목)로 여섯 명까지 보입니다. 추천 카드는 사람 카드와 같은 카드 틀입니다(12/1: 왼쪽 사진, 상단줄 이름과 오른쪽 ＋ · ×, 본문줄 편 수와 최근 논문). ＋로 더하고 ×로 이 추천에서만 뺍니다. 같은 사람인지는 성과 이름 첫 글자로 봅니다.</> },
  ],
}

export const en: AboutSection = {
  title: 'People',
  items: [
    { text: <>As in the library sidebars, the top row of the left sidebar is "All people", the view of everyone (11/29); right below it is "Me" (the author matching your Google account) on its own; click it to go to your research profile page (affiliation, email, choosing note authors). When you connect Google on the Account page, your Google name, email and photo add you as an author, so you appear here as a researcher (if you are already an author, only empty fields are filled; add your affiliation on your page). Below it is the list of people, with ★ on favorites.</> },
    { text: <>The home screen shows people cards. "All · By institution · By field" to the right of the "People" heading picks the grouping, and it starts at "All" (no groups). A card shows a circle with initials (the preview on the left of the card frame), the name with ☆ in the end slot (in note author lists a remove × instead, always shown), the affiliation (or the memo when there is none), and the main field as a pill tag under it (12/1 one card design: hovering gives a darker border and a shadow). No icons that guess gender are used.</> },
    { text: <>The people you add are shared by all your computers (11/20): each sync through the personal repository follows the computer that changed the list last, so people added or removed on one Mac show the same on the others. People added separately on each Mac before this are merged at the first sync.</> },
    { text: <>The list of people puts favorites (★) first, then alphabetical order (decided 10/4). A card shows only one main field tag and the count of the rest ("+2"; hover for names).</> },
    { text: <>People who appear in two or more papers in your notes' references show as small suggestion cards (name, paper count and latest year, latest paper title), up to six. A suggestion card uses the same card frame as a person card (12/1: photo on the left, name on the top row with ＋ and × on the right, paper count and latest paper on the body row). Add with ＋, and × removes them from these suggestions only. Whether two entries are the same person is judged by surname and first initial.</> },
  ],
}
