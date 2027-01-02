/* 첫 목업의 아이콘을 옮겼다. 선 굵기·크기는 CSS가 정한다. */
export const Icon = {
  manuscript: <svg viewBox="0 0 24 24"><rect x="5" y="3.5" width="14" height="17" rx="1.5" /><path d="M8 3.5v17M11 8h5M11 12h5M11 16h3" /></svg>,
  /** 폰의 아래 탭 (2027-01-02 사용자가 고른 아이콘 「가」): 대화 · 중앙 · 둘러보기 */
  chats: <svg viewBox="0 0 24 24"><path d="M4 5.5h10.5A1.5 1.5 0 0 1 16 7v5.5a1.5 1.5 0 0 1-1.5 1.5H8.5L5 17v-3H4a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 4 5.5z" /><path d="M19 9.5h1a1.5 1.5 0 0 1 1.5 1.5v5.5A1.5 1.5 0 0 1 20 18h-.5v3L16 18h-4" /></svg>,
  hub: <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2" /><circle cx="5" cy="5.5" r="1.8" /><circle cx="19" cy="5.5" r="1.8" /><circle cx="5" cy="18.5" r="1.8" /><circle cx="19" cy="18.5" r="1.8" /><path d="M9.7 9.8 6.3 6.8M14.3 9.8l3.4-3M9.7 14.2l-3.4 3M14.3 14.2l3.4 3" /></svg>,
  browse: <svg viewBox="0 0 24 24"><rect x="4" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" /></svg>,
  home: <svg viewBox="0 0 24 24"><path d="M4 11l8-7 8 7" /><path d="M6 9.5V20h4.5v-5.5h3V20H18V9.5" /></svg>,
  folder: <svg viewBox="0 0 24 24"><path d="M3.5 18.5v-12h6l2 2.5h9v9.5z" /></svg>,
  back: <svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg>,
  forward: <svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" /></svg>,
  block: <svg viewBox="0 0 24 24"><path d="M7 4h7l4 4v12H7z" /><path d="M14 4v4h4M10 12h5M10 16h5" /></svg>,
  tree: <svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="2" /><circle cx="6" cy="19" r="2" /><circle cx="18" cy="19" r="2" /><path d="M12 7v4M12 11c-6 0-6 3-6 6M12 11c6 0 6 3 6 6" /></svg>,
  /** 연구(프로젝트): 플라스크 (10/16 아이콘 검토). Git 갈래 `branch`와 따로 둔다 */
  research: <svg viewBox="0 0 24 24"><path d="M14 3v5.5l5.6 9.8A1.8 1.8 0 0 1 18 21H6a1.8 1.8 0 0 1-1.6-2.7L10 8.5V3" /><path d="M6.8 15h10.4M8.5 3h7" /></svg>,
  /** 공부 (학사모) · 일정 · 개발 현황 (12/26 폰) */
  study: <svg viewBox="0 0 24 24"><path d="M12 5L2.5 9.5 12 14l9.5-4.5zM6.5 11.5V16c1.5 1.5 3.5 2.2 5.5 2.2s4-.7 5.5-2.2v-4.5M21.5 9.5V15" /></svg>,
  calendar: <svg viewBox="0 0 24 24"><rect x="4" y="5.5" width="16" height="14" rx="2" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" /></svg>,
  bars: <svg viewBox="0 0 24 24"><path d="M5 20V11M12 20V4M19 20v-6" /></svg>,
  library: <svg viewBox="0 0 24 24"><path d="M5 4.5h4v15H5zM10 4.5h4v15h-4z" /><path d="M15.5 5.2l3.6-1 3.4 14.5-3.6 1z" transform="translate(-2 0.5)" /></svg>,
  search: <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6" /><path d="M20 20l-4.5-4.5" /></svg>,
  /** 돋보기 안 체크: 다른 에이전트의 검토 (11/23 시안 side-icons-review-changes 안 가) */
  inspect: <svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M20 20l-4.8-4.8M7.8 10.7l1.9 1.9 3.6-3.7" /></svg>,
  // 설정: 이가 분명한 톱니바퀴. 전 아이콘은 밝기 조절처럼 보였고(피드백 10/1 19:37) 조절 막대도 다시 지적됨(10/2 23:10). 모양은 Lucide "settings" (ISC)
  network: <svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3" /><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" /><circle cx="17" cy="9" r="2.3" /><path d="M16 14.2c2.5-.3 4.2 1.3 4.6 4.3" /></svg>,
  settings: <svg viewBox="0 0 24 24"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" /><circle cx="12" cy="12" r="3" /></svg>,
  /** 저장소: 폴더 (10/28 시안 5절 코멘트 "저장소는 폴더 아이콘"). 프로젝트 정보는 i가 든 네모라 겹치지 않는다 */
  repo: <svg viewBox="0 0 24 24"><path d="M3.5 7a1.5 1.5 0 0 1 1.5-1.5h4.3l2 2.3H19a1.5 1.5 0 0 1 1.5 1.5v8.7A1.5 1.5 0 0 1 19 19.5H5A1.5 1.5 0 0 1 3.5 18z" /></svg>,
  /** Finder에서 보기 (윈도우: 탐색기): 열린 폴더 (11/30 「이 대화」 작업 폴더). 닫힌 폴더 `repo`는 저장소 화면만 */
  reveal: <svg viewBox="0 0 24 24"><path d="M3.5 18V6a1.5 1.5 0 0 1 1.5-1.5h4.2l2 2.3H17a1.5 1.5 0 0 1 1.5 1.5V10.5" /><path d="M3.5 18l2.6-6.4a1.5 1.5 0 0 1 1.4-.9h12.4a1 1 0 0 1 .9 1.4l-2.4 5.9a1.5 1.5 0 0 1-1.4 1H5a1.5 1.5 0 0 1-1.5-1.5z" /></svg>,
  /** 프로젝트 정보: i가 든 둥근 네모 (소개의 i는 동그라미) */
  projectInfo: <svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M12 11v5.5M12 7.6v.1" /></svg>,
  /** 수정 검토: ± 문서 (바뀐 곳 검토, GitHub diff와 같은 그림). 돋보기는 검색만 */
  /** 둥근 네모 안 ±: 에이전트 대화 사이드바의 변경사항 (11/24 시안 side-icons-review-changes 박스 ±) */
  diff: <svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M9 9.5h6M12 6.5v6M9 16h6" /></svg>,
  review: <svg viewBox="0 0 24 24"><path d="M14.5 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V7.5z" /><path d="M9 10.5h6M12 7.5v6M9 17h6" /></svg>,
  /** 버전 기록: 시계 (소개 · 노트 머리줄 오른쪽, 11/11 안 C′) */
  history: <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></svg>,
  eye: <svg viewBox="0 0 24 24"><path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></svg>,
  info: <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5.5M12 7.6v.1" /></svg>,
  /** 오류: 비정상으로 끝난 차례의 안내 말풍선 (12/27) */
  alert: <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V13M12 16.4v.1" /></svg>,
  link: <svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2" /></svg>,
  trash: <svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13" /><path d="M10.5 11v5M13.5 11v5" /></svg>,
  // 순서 바꾸기·빼기·더하기 (내보내기 표, 10/4 18:58 "화살표 굵기를 키워줘")
  mic: <svg viewBox="0 0 24 24"><rect x="8.5" y="2" width="7" height="13" rx="3.5"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4"/></svg>,
  up: <svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6" /></svg>,
  down: <svg viewBox="0 0 24 24"><path d="M12 5v14M6 13l6 6 6-6" /></svg>,
  x: <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg>,
  plus: <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>,
  play: <svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z" /></svg>,
  /** 내보내기: 상자에서 위로 나가는 화살표 (맥의 "공유"와 같은 그림, 10/21 받기 기호와 나눔) */
  share: <svg viewBox="0 0 24 24"><path d="M12 14V3.5M8 7.5L12 3.5l4 4" /><path d="M8.5 10.5H6.5v9h11v-9h-2" /></svg>,
  /** 새 버전 받기: 흔한 다운로드 기호 (아래 화살표와 받침 선, 10/21 사용자) */
  update: <svg viewBox="0 0 24 24"><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5" /><path d="M5 19h14" /></svg>,
  /** 복사: 겹친 네모 둘 */
  copy: <svg viewBox="0 0 24 24"><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" /></svg>,
  pencil: <svg viewBox="0 0 24 24"><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z" /><path d="M13.5 7.5l3 3" /></svg>,
  highlight: <svg viewBox="0 0 24 24"><path d="M14.5 4.5l5 5-8 8H6.5v-5z" /><path d="M4 20.5h9" /></svg>,
  comment: <svg viewBox="0 0 24 24"><path d="M5 5h14a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 17h-8l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 5 5z" /><path d="M8 10h8M8 13.2h5" /></svg>,
  /** 겹친 말풍선 둘: 확장 「토론」 (12/29) */
  debate: <svg viewBox="0 0 24 24"><path d="M4.5 4h9A1.5 1.5 0 0 1 15 5.5v5a1.5 1.5 0 0 1-1.5 1.5H8l-3 2.8V12h-.5A1.5 1.5 0 0 1 3 10.5v-5A1.5 1.5 0 0 1 4.5 4z" /><path d="M18 9h1.5a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5H19v2.8L16 17h-4.5a1.5 1.5 0 0 1-1.5-1.5" /></svg>,
  // 칸 여닫기 (10/5 시안 "칸 여닫기 아이콘"): 여닫는 쪽을 채운 네모. 두 칸은 떨어진 네모 둘
  panelLeft: <svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="14" rx="2" /><path d="M5.5 5H9v14H5.5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" fill="currentColor" /></svg>,
  panelRight: <svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="14" rx="2" /><path d="M18.5 5H15v14h3.5a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2z" fill="currentColor" /></svg>,
  split: <svg viewBox="0 0 24 24"><rect x="3" y="5" width="8" height="14" rx="1.6" /><rect x="13" y="5" width="8" height="14" rx="1.6" /></svg>,
  /** 배치 고치기: 크기가 다른 네모 넷 (오른쪽 레일 맨 아래, 12/26) */
  layout: <svg viewBox="0 0 24 24"><rect x="4" y="4" width="7" height="9" rx="1.5" /><rect x="13" y="4" width="7" height="5" rx="1.5" /><rect x="4" y="15" width="7" height="5" rx="1.5" /><rect x="13" y="11" width="7" height="9" rx="1.5" /></svg>,
  /** 대화의 도구: 속을 채운 같은 정사각형 넷, 2×2 (2027-01-01 피드백 두 번: 점 아홉 → 점 넷 → 정사각형 넷). 14px에서 한 변 4px · 사이 2px. 크기가 다른 빈 네모 넷(layout)은 배치 고치기 */
  tools: <svg viewBox="0 0 24 24">{[3.5, 13.5].flatMap((y) => [3.5, 13.5].map((x) => <rect key={`${x}-${y}`} x={x} y={y} width="7" height="7" rx="1" fill="currentColor" stroke="none" />))}</svg>,
  /** 메모: 접힌 귀퉁이 종이 (연필은 고치기만) */
  memo: <svg viewBox="0 0 24 24"><path d="M5 4.5h14v9.5l-5.5 5.5H5z" /><path d="M13.5 19.5V14H19M8.5 9h7M8.5 12h4" /></svg>,
  /** 가리키기: 점선 네모와 화살표 (화면 부위 고르기, 10/16). 핀은 피드백만 */
  point: <svg viewBox="0 0 24 24"><path d="M12 12.6a.5.5 0 0 1 .65-.65l8.5 3.3a.5.5 0 0 1-.03.94l-3.3 1a1 1 0 0 0-.66.66l-1 3.3a.5.5 0 0 1-.94.03z" /><path d="M5 3.5A1.5 1.5 0 0 0 3.5 5M19 3.5A1.5 1.5 0 0 1 20.5 5M5 20.5A1.5 1.5 0 0 1 3.5 19M9 3.5h1.5M9 20.5h1.5M14 3.5h1M3.5 9v1.5M20.5 9v1.5M3.5 14v1" /></svg>,
  /** 피드백: 위치 핀 + 글줄 ("이 자리에 남긴 말"). 말풍선은 코멘트만 */
  feedback: <svg viewBox="0 0 24 24"><path d="M12 21s-6.5-5.4-6.5-11a6.5 6.5 0 0 1 13 0c0 5.6-6.5 11-6.5 11z" /><path d="M9.5 8.6h5M9.5 11.6h3.2" /></svg>,
  /** 더 보기 메뉴 ⋯ */
  more: <svg viewBox="0 0 24 24"><circle cx="6" cy="12" r="1.4" fill="currentColor" /><circle cx="12" cy="12" r="1.4" fill="currentColor" /><circle cx="18" cy="12" r="1.4" fill="currentColor" /></svg>,
  // 사이드바 블록 (10/4 08:42 피드백: 더 알아보기 쉬운 아이콘). 작업 = 체크한 상자, 노트 = 공책, 참고 자료 = 클립
  /** 작업(화면) · 맡긴 일: 클립보드와 체크 (10/16). 할 일 종류는 빈 체크 상자 `todo` */
  task: <svg viewBox="0 0 24 24"><rect x="8.5" y="2.5" width="7" height="4" rx="1" /><path d="M15.5 4.5h2A1.5 1.5 0 0 1 19 6v14a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 20V6a1.5 1.5 0 0 1 1.5-1.5h2" /><path d="M9 14l2 2 4-4" /></svg>,
  clip: <svg viewBox="0 0 24 24"><path d="M19 11.5l-7.3 7.3a4.5 4.5 0 0 1-6.4-6.4l7.6-7.6a3 3 0 0 1 4.2 4.2l-7.5 7.5a1.5 1.5 0 0 1-2.1-2.1l6.8-6.8" /></svg>,
  // 노트·탭 기호 (2026-10-04 기호와 행동: 글자 기호 § ◇ ▤ ⎙ 대신 같은 선 그림). 연구노트 = block, 지도 = tree
  concept: <svg viewBox="0 0 24 24"><path d="M12 3.5l8.5 8.5-8.5 8.5L3.5 12z" /></svg>,
  paper: <svg viewBox="0 0 24 24"><path d="M3.5 6c3-1.3 5.8-1.3 8.5.5 2.7-1.8 5.5-1.8 8.5-.5v13c-3-1.3-5.8-1.3-8.5.5-2.7-1.8-5.5-1.8-8.5-.5z" /><path d="M12 6.5v13" /></svg>,
  papers: <svg viewBox="0 0 24 24"><path d="M8 3.5h7l4 4v11H8z" /><path d="M15 3.5v4h4" /><path d="M5 7v13.5h10" /></svg>,
  pdf: <svg viewBox="0 0 24 24"><path d="M7 3.5h7l4 4v13H7z" /><path d="M14 3.5v4h4" /></svg>,
  /** 라이브러리 저장 위치 (10/6 라이브러리 정보): Git 갈래 · iCloud 구름 · Google Drive 세모 */
  branch: <svg viewBox="0 0 24 24"><circle cx="7" cy="5.5" r="2" /><circle cx="7" cy="18.5" r="2" /><circle cx="17" cy="8" r="2" /><path d="M7 7.5v9M17 10c0 4-10 2.5-10 6.5" /></svg>,
  /** PR: 갈래가 본줄기로 들어가는 화살표 (2027-01-01 대화의 링크 칸). 흐름 화면의 `branch`와 따로 둔다 */
  pull: <svg viewBox="0 0 24 24"><circle cx="6.5" cy="5.5" r="2" /><circle cx="6.5" cy="18.5" r="2" /><circle cx="17.5" cy="18.5" r="2" /><path d="M6.5 7.5v9M17.5 16.5V9a3.5 3.5 0 0 0-3.5-3.5h-2.5M14 2.8l-2.7 2.7L14 8.2" /></svg>,
  cloud: <svg viewBox="0 0 24 24"><path d="M7.5 18.5h9.5a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7 9.6a4.5 4.5 0 0 0 .5 8.9z" /></svg>,
  drive: <svg viewBox="0 0 24 24"><path d="M9 4.5h6l6 10.5-3 5H6l-3-5z" /><path d="M9 4.5l6 10.5H3M15 4.5L9 15M6 20l3-5M18 20l-3-5" /></svg>,
  /** 서버 (11/30 1단계 「서버 화면 열기」): 서버 상자 두 칸과 불 (구름은 iCloud가 쓴다) */
  server: <svg viewBox="0 0 24 24"><rect x="4" y="4.5" width="16" height="6.5" rx="1.5" /><rect x="4" y="13" width="16" height="6.5" rx="1.5" /><path d="M7.5 7.75h.01M7.5 16.25h.01M11 7.75h5.5M11 16.25h5.5" /></svg>,
  figures: <svg viewBox="0 0 24 24"><circle cx="8.5" cy="8.5" r="4" /><path d="M15.5 11l5 8.5h-10z" /><path d="M3.5 19.5h6" /></svg>,
  image: <svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="14" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="M5 17l4.5-4.5 3.5 3.5 2.5-2.5L19 17" /></svg>,
  slides: <svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="11" rx="1.5" /><path d="M12 16v3.5M8.5 19.5h7" /></svg>,
  /** 진술: ⊢ (수학의 주장 기호, 10/16) */
  statement: <svg viewBox="0 0 24 24"><path d="M7 4.5v15M7 12h11" /></svg>,
  // 피드백 처리 확인 (10/4 19:06 "승인/반려 아이콘으로"): 승인 = 체크, 반려(10/7부터 화면 이름 "수정 요청") = 되돌려 보내는 꺾인 화살표 (× ·휴지통과 겹치지 않게). 10/7부터 둘 다 동그라미로 감싼다
  /** 동기화하기 (저장소 표의 받기 · 올리기) */
  sync: <svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 0 1 14-5.3L20 9" /><path d="M20 4v5h-5" /><path d="M20 12a8 8 0 0 1-14 5.3L4 15" /><path d="M4 20v-5h5" /></svg>,
  /** 다시 열기: 가운데 점이 든 동그라미 + 화살표 (GitHub의 다시 연 이슈와 같은 그림, 10/16). 도는 화살표 둘 `sync`는 동기화하기만 */
  reopen: <svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.6-5.9" /><path d="M20 4v4h-4" /><circle cx="12" cy="12" r="1.6" /></svg>,
  fold: <svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6" /></svg>,
  /** 고르기 메뉴를 여는 ▾ (검토 카드의 받을 대화 고르기, 12/1) */
  caret: <svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" /></svg>,
  check: <svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>,
  /** 피드백 승인 (10/7 사용자 "체크에 동그라미"): 다른 곳의 체크(끝냄·확인됨)와 구별되게 동그라미로 감싼다 */
  /** 설명 보기: 동그라미 안 ? (10/14). 동그라미 없는 ?는 Claude에게 묻기 */
  help: <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5" /><path d="M9.6 9.6a2.4 2.4 0 1 1 3.3 2.2c-.6.3-.9.8-.9 1.4v.6" /><path d="M12 16.4v.1" /></svg>,
  approve: <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5" /><path d="M8.2 12.2l2.6 2.6 5-5.2" /></svg>,
  /** 되돌리기 (고침 검토, 10/13 시안): 왼쪽으로 굽은 화살표. (12/1 전 반려 기호 sendBack은 의견 보내기로 바뀌어 없앰) */
  revert: <svg viewBox="0 0 24 24"><path d="M9 14L4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg>,
  /** 앞뒤 펼치기 · 접기 (고침 검토): 바깥으로 벌어진 겹꺾쇠 · 안으로 모인 겹꺾쇠 */
  expand: <svg viewBox="0 0 24 24"><path d="M7 9l5-5 5 5" /><path d="M7 15l5 5 5-5" /></svg>,
  collapse: <svg viewBox="0 0 24 24"><path d="M7 4l5 5 5-5" /><path d="M7 20l5-5 5 5" /></svg>,
  card: <svg viewBox="0 0 24 24"><rect x="4" y="6" width="16" height="12" rx="2.5" /><path d="M8 10.5h8M8 13.5h5" /></svg>,
  /** 라이브러리 목록 (사이드바 "목록" 줄): 점 셋과 줄 셋 */
  list: <svg viewBox="0 0 24 24"><path d="M9 6.5h11M9 12h11M9 17.5h11" /><path d="M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" /></svg>,
  /** 터미널: 「>_」 (에이전트 대화 머리, 11/19) */
  terminal: <svg viewBox="0 0 24 24"><path d="M5 7l5 5-5 5M12.5 17.5h6.5" /></svg>,
  /** 칸을 크게 · 원래대로 */
  /** 지식 지도 초점 보기: 이웃 (가운데 점과 고리 하나) · 두 단계 (고리 둘) */
  ring1: <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="2" fill="currentColor" /><circle cx="12" cy="12" r="6.5" /></svg>,
  ring2: <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="2" fill="currentColor" /><circle cx="12" cy="12" r="5.5" /><circle cx="12" cy="12" r="9.5" strokeDasharray="2 2.6" /></svg>,
  minus: <svg viewBox="0 0 24 24"><path d="M5 12h14" /></svg>,
  maximize: <svg viewBox="0 0 24 24"><path d="M14 4.5h5.5V10M10 19.5H4.5V14M19.5 4.5l-6 6M4.5 19.5l6-6" /></svg>,
  minimize: <svg viewBox="0 0 24 24"><path d="M19.5 10H14V4.5M4.5 14H10v5.5M14 10l5.5-5.5M10 14l-5.5 5.5" /></svg>,
  /** 넓게 보기 (앱 안에서 더 넓은 화면으로, 11/30): 네 귀퉁이로 벌어지는 화살표. 칸 크게 `maximize`(대각 화살표 둘)와 따로 둔다 */
  widen: <svg viewBox="0 0 24 24"><path d="M4 9V4h5M4 4l5.5 5.5M20 9V4h-5M20 4l-5.5 5.5M4 15v5h5M4 20l5.5-5.5M20 15v5h-5M20 20l-5.5-5.5" /></svg>,
  /** 질문(기록 종류): 물음표가 든 말풍선. 말풍선은 기록 묶음의 그림이다 (10/16) */
  ask: <svg viewBox="0 0 24 24"><path d="M5 5h14a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 17h-8l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 5 5z" /><path d="M10 9.3a2 2 0 1 1 2.6 1.9c-.5.2-.6.6-.6 1v.4M12 14.4v.1" /></svg>,
  /** 지시(기록 종류): 종이비행기, 에이전트에게 보낸다 (10/16) */
  send: <svg viewBox="0 0 24 24"><path d="M14.5 21.2a.5.5 0 0 0 .93-.03l6-17.2a.5.5 0 0 0-.64-.64l-17.2 6a.5.5 0 0 0-.03.93l7.2 2.9a1.5 1.5 0 0 1 .84.84z" /><path d="M21.3 2.7l-10.4 10.4" /></svg>,
  /** 할 일(기록 종류): 목록 모양 — 체크 하나와 줄 셋 (12/1 「카드 통일」, 그 전에는 빈 체크 상자). 끝내기는 카드 상단줄 오른쪽 ✓ */
  todo: <svg viewBox="0 0 24 24"><path d="M4 7l1.6 1.6L8.5 5.5M11.5 7h8.5M11.5 12h8.5M11.5 17h8.5M5.5 12h.01M5.5 17h.01" /></svg>,
  /** Claude에게 묻기: 반짝이 (AI가 하는 행동에만, 10/16) */
  spark: <svg viewBox="0 0 24 24"><path d="M10 15.3a2 2 0 0 0-1.3-1.3l-5.3-1.5a.5.5 0 0 1 0-1l5.3-1.5A2 2 0 0 0 10 8.7l1.5-5.3a.5.5 0 0 1 1 0L14 8.7a2 2 0 0 0 1.3 1.3l5.3 1.5a.5.5 0 0 1 0 1L15.3 14a2 2 0 0 0-1.3 1.3l-1.5 5.3a.5.5 0 0 1-1 0z" /><path d="M19.5 3v3.5M21.25 4.75h-3.5" /></svg>,
  /** 모든 대화 (왼쪽 레일의 에이전트, 11/28 틀 「모아 보기는 같은 기호에 목록 줄」): 반짝이 + 목록 줄 셋. 오른쪽 레일의 「이것의 대화」는 Icon.spark */
  sparkList: <svg viewBox="0 0 24 24"><g transform="scale(.74)" strokeWidth="2.3"><path d="M10 15.3a2 2 0 0 0-1.3-1.3l-5.3-1.5a.5.5 0 0 1 0-1l5.3-1.5A2 2 0 0 0 10 8.7l1.5-5.3a.5.5 0 0 1 1 0L14 8.7a2 2 0 0 0 1.3 1.3l5.3 1.5a.5.5 0 0 1 0 1L15.3 14a2 2 0 0 0-1.3 1.3l-1.5 5.3a.5.5 0 0 1-1 0z" /></g><path d="M14.5 14.5h7M14.5 18h7M14.5 21.5h7" /></svg>,
  /** 앱 밖으로 (브라우저 · 다른 앱): 상자에서 밖으로 나가는 화살표 (Material open_in_new · Lucide external-link와 같은 뜻, 11/30 사용자 결정).
   *  앱 안에서 가는 것은 대상 이름 `.a`, 앱 안에서 넓게 보는 것은 `widen` */
  external: <svg viewBox="0 0 24 24"><path d="M14 4.5h5.5V10M19.5 4.5L11 13" /><path d="M17.5 13.5v5a1.5 1.5 0 0 1-1.5 1.5H6a1.5 1.5 0 0 1-1.5-1.5V8A1.5 1.5 0 0 1 6 6.5h5" /></svg>,
  /** 노트에서 이 자리로: 글 줄을 가리키는 화살표 (수정 검토의 바뀐 곳, 10/19) */
  /** 글 속 앱 안 링크(#/…)의 갈 곳 표시 → (12/2, linkMark.tsx). 열기 · 이동 */
  goto: <svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6" /></svg>,
  gotoSpot: <svg viewBox="0 0 24 24"><path d="M3.5 12h9M9.5 8l4 4-4 4" /><path d="M16.5 6.5h4M16.5 12h4M16.5 17.5h4" /></svg>,
  /** AGENTS.md: 로봇 (에이전트가 읽는 규칙, 10/16) */
  bot: <svg viewBox="0 0 24 24"><path d="M12 8V4.5H8.5" /><rect x="4.5" y="8" width="15" height="11.5" rx="2" /><path d="M2.5 13.5h2M19.5 13.5h2M9.5 12.5v2M14.5 12.5v2" /></svg>,
  /** 주제: 겹친 층 (노트를 묶는다, 10/16). 카드 `card`는 검색의 카드만 */
  layers: <svg viewBox="0 0 24 24"><path d="M12.7 3.2a1.6 1.6 0 0 0-1.4 0L3.6 6.8a.8.8 0 0 0 0 1.4l7.7 3.6a1.6 1.6 0 0 0 1.4 0l7.7-3.6a.8.8 0 0 0 0-1.4z" /><path d="M3.2 12.2l8.1 3.7a1.6 1.6 0 0 0 1.4 0l8.1-3.7M3.2 16.7l8.1 3.7a1.6 1.6 0 0 0 1.4 0l8.1-3.7" /></svg>,
  /** 즐겨찾기: 별. 켜짐은 `.on`으로 속을 채운다 (빈 별 · 찬 별 짝) */
  star: <svg viewBox="0 0 24 24"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></svg>,
  /** 마감 (달력): 깃발 */
  flag: <svg viewBox="0 0 24 24"><path d="M5.5 21V4M5.5 4H18l-2.5 4 2.5 4H5.5" /></svg>,
  /** 상태 바꿈 (달력·일지의 기록 표시): 맞선 두 화살표 */
  swap: <svg viewBox="0 0 24 24"><path d="M8 3.5L4 7.5l4 4M4 7.5h16M16 12.5l4 4-4 4M20 16.5H4" /></svg>,
  /** 확인 전 (개념노트): 빈 동그라미. 확인함은 체크 `check` */
  unchecked: <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7.5" /></svg>,
  /** 보관함 (에이전트 대화 목록 맨 아래): 뚜껑 덮인 상자 */
  /** 새 대화 (11/20 시안 1절, Claude 앱의 새 채팅처럼 네모 위 연필) */
  compose: <svg viewBox="0 0 24 24"><path d="M11 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5" /><path d="M17.6 3.6a1.9 1.9 0 0 1 2.8 2.8L12.5 14.3l-3.5 1 1-3.5z" /></svg>,
  /** 메뉴 (대화 목록의 대상 메뉴, 11/20 19:20 "앞에 햄버거 아이콘"): 가로줄 셋 */
  bell: <svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></svg>,
  menu: <svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16" /></svg>,
  /** 여러 개 고르기 (대화 목록, 11/20 시안 1절): 체크 든 네모 */
  /** 위에 고정: 압정 (11/28 기록 카드) */
  pin: <svg viewBox="0 0 24 24"><path d="M9 4h6l-1 6 3 3.5H7L10 10z" /><path d="M12 13.5V20" /></svg>,
  /** 필터: 깔때기 */
  filter: <svg viewBox="0 0 24 24"><path d="M4 5.5h16l-6.2 7.2v5.6l-3.6 1.7v-7.3z" /></svg>,
  /** 정렬: 위아래 화살표 */
  sort: <svg viewBox="0 0 24 24"><path d="M8 19V5M4.5 8.5L8 5l3.5 3.5M16 5v14M12.5 15.5L16 19l3.5-3.5" /></svg>,
  /** 답하기 · 의견 보내기: 돌아가는 화살표 (11/28 기록 카드의 오른쪽 아래) */
  reply: <svg viewBox="0 0 24 24"><path d="M9.5 7L5 11.5 9.5 16" /><path d="M5 11.5h9a5 5 0 0 1 5 5V18" /></svg>,
  pick: <svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8.5 12l2.5 2.5 4.5-5" /></svg>,
  /** 작업물 (12/2 「작업물 · Outputs」): 상자. 대화가 건넨 결과 · 데이터 · 그림 · 보고서 */
  outputs: <svg viewBox="0 0 24 24"><path d="M12 3.5l7.5 4.2v8.6L12 20.5l-7.5-4.2V7.7z" /><path d="M4.5 7.7L12 12l7.5-4.3M12 12v8.5" /></svg>,
  /** 기계 검증 (명세 123): 체크가 든 방패 */
  verify: <svg viewBox="0 0 24 24"><path d="M12 3l7.5 2.8v5.4c0 4.6-3.1 8-7.5 9.8-4.4-1.8-7.5-5.2-7.5-9.8V5.8z" /><path d="M8.6 12l2.4 2.4 4.4-4.6" /></svg>,
  archive: <svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="4" rx="1" /><path d="M5 8.5v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-10M10 12.5h4" /></svg>,
  /** 대화 입력란 ＋ 메뉴 (12/2): 명령 · 스킬 고르기(네모 안 /) · 지금 화면 추가(창). 따옴표는 고른 글 첨부 */
  command: <svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M14 8l-4 8" /></svg>,
  screen: <svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="14" rx="2" /><path d="M3.5 9h17M6.5 7h.01M8.5 7h.01" /></svg>,
  /** 화면 녹화 (2027-01-01): 화면 안의 꽉 찬 점 */
  record: <svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="14" rx="2" /><circle cx="12" cy="12" r="3" fill="currentColor" /></svg>,
  quote: <svg viewBox="0 0 24 24"><path d="M10 7.5c-2.5.8-4 2.8-4 5.5v3.5h4V13H7.5M18 7.5c-2.5.8-4 2.8-4 5.5v3.5h4V13h-2.5" /></svg>,
  /** 잠긴 글 (명세 133): 사용자가 승인해야 바뀌는 글과 폴더 */
  lock: <svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="1.5" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></svg>,
}
