import type { ReactNode } from 'react'
import type { ColorRow, SymbolRow } from './types'

// 소개 › 기호와 의미 쪽의 색 표와 기호 표 (AboutPage.tsx가 그린다). 한국어(_KO)와 영어(_EN)는 줄이 같고 함께 고친다.

/**
 * 기호와 뜻 표 (10/4 17:57 피드백 "기호별 상태의미를 모아두는 표를 만들자"). 화면 기준 쪽에 보인다.
 * .agents/design/design-system.md 4절과 같은 내용이다. 기호를 바꾸면 둘 다 고친다.
 */
/**
 * 색과 뜻 표 (10/4 사용자 "색의 의미를 표로"). 무채색이 기본이고 색은 아래 뜻에만 쓴다.
 * status가 있으면 상태 색 점으로, 없으면 token 색의 네모로 보여 준다. 값은 tokens.css
 */
export const COLOR_ROWS_KO: ColorRow[] = [
  { status: 'in-progress', color: '파랑', name: '진행', meaning: '하고 있는 일', where: '노트, 작업, 프로젝트, 진술의 증명' },
  { status: 'blocked', color: '주황', name: '멈춤', meaning: '무엇을 기다리는 중, 곧 다시. 다시 시작할 조건을 함께 적습니다. 작업의 판정 대기도 같은 색(이름은 판정 대기)', where: '노트, 작업, 프로젝트, 진술의 증명' },
  { status: 'stopped', color: '짙은 회색 고리', name: '폐기', meaning: '그만둔 일 (지우지는 않음). 속이 빈 고리라 색이 안 보여도 구별됩니다', where: '노트, 작업' },
  { status: 'solved', color: '청록', name: '해결', meaning: '끝남 (프로젝트와 피드백은 "완료"). ✓ 표시는 이 색이 아니라 무채색입니다', where: '노트, 작업, 프로젝트, 진술' },
  { status: 'none', color: '옅은 회색', name: '증명 작업 없음', meaning: '아직 증명을 붙이지 않은 진술', where: '진술' },
  { token: '--s-progress', color: '파랑', name: '새로 온 것', meaning: '아직 열어 보지 않은 소식 · 처음 보는 항목의 점. 진행과 같은 파랑이지만 진행 중인 것이 나오지 않는 목록에서만 씁니다 (11/23)', where: '알림 종의 새 소식, 네트워킹의 새 논문, 레일 네트워킹 버튼의 새 추천' },
  { token: '--s-blocked', color: '주황', name: '사용자 차례', meaning: '사용자가 답하거나 확인 항목. 에이전트의 답이나 처리를 기다리는 표시는 회색입니다', where: '레일 배지, 홈 확인 필요, 피드백 확인 필요, 기록 화면 맨 위의 사용자가 답할 것, 라이브러리 점검, 마감 ⚑' },
  { token: '--s-connected', color: '초록', name: '연결됨', meaning: '이 컴퓨터가 서버로 정한 컴퓨터에 닿아 있음. 서버 연결에만 쓰고, 모름 · 다시 잇는 중 · 오프라인이면 점이 없습니다 (11/30 사용자 결정, 뜻이 있는 색 일곱째)', where: '상단바 서버 아이콘 오른쪽 위 점' },
  { token: '--s-caution', color: '노랑(호박색)', name: '주의', meaning: '지금 답할 것은 아니지만 알아 둘 것: 오래됨 · 다름 · 갈림 · 경고. 주황(사용자 차례 · 멈춤)과 나눠 씁니다 (11/27)', where: '멈춘 대화, 기기 버전 다름, 단체방 판정 갈림, 오래된 규칙, 동기화 경고, 커밋 안 한 파일 점, PDF 이전 결과, 경고 상자, 옮기지 않은 노트 점 · 작업 현황의 오류 줄 점(11/29)' },
  { token: '--text-2', color: '회색', name: '에이전트 차례·처리 상태', meaning: '에이전트의 답이나 처리를 기다리는 것과 피드백의 처리 상태', where: '질문의 에이전트 대기, 피드백 상태 태그, ✓ 끝남·확인됨' },
  { token: '--primary', color: '검정 (설정의 강조 색)', name: '주 버튼·선택', meaning: '화면에서 가장 중요한 버튼 하나와 지금 고른 것', where: '모든 화면' },
  { token: '--danger', color: '빨강', name: '삭제·오류', meaning: '지우면 사라짐, 또는 실패함 (!)', where: '삭제 확인, 컴파일 오류, 이번 컴파일 실패' },
  { token: '--focus-line', color: '노랑', name: '지금 가리키는 곳', meaning: '방금 옮겨 간 줄이나 PDF 위치, 하이라이트', where: '원고, PDF, 홈 달력' },
  { token: '--proj-1', color: '여러 색', name: '프로젝트 구분', meaning: '프로젝트마다 다른 색 (상태가 아님)', where: '홈 달력' },
  { token: '--banner-bg', color: '노랑', name: '예제 모드', meaning: '개발용 예제 연구를 보고 있음', where: '맨 위 배너' },
]

export const SYMBOL_GROUPS_KO = (g: { icons: Record<'pencil' | 'trash' | 'play' | 'share' | 'update' | 'comment' | 'approve' | 'memo' | 'feedback' | 'panelLeft' | 'more' | 'reopen' | 'search' | 'server' | 'plus' | 'x' | 'up' | 'down' | 'todo' | 'ask' | 'send' | 'spark' | 'star' | 'check' | 'unchecked' | 'flag' | 'swap' | 'compose' | 'widen' | 'external', ReactNode>; logo: ReactNode }): { title: string; note: string; rows: SymbolRow[] }[] => [
  {
    title: '행동', note: '늘 무채색입니다. 한 행동에 이름 하나·기호 하나.',
    rows: [
      { mark: g.icons.plus, name: '추가', meaning: '새로 만들거나 넣기', where: '모든 목록' },
      { mark: g.icons.compose, name: '새 대화', meaning: '고른 대상(프로젝트 · 앱 개발)에서 에이전트 대화를 새로 열기. 항목 수정 연필과 달리 네모 위에 연필', where: '에이전트 화면 대화 목록의 머리줄' },
      { mark: g.icons.pencil, name: '수정', meaning: '그 항목의 입력란 열기', where: '항목 오른쪽 위 (좁은 패널은 늘 보임)' },
      { mark: g.icons.trash, name: '삭제', meaning: '사라짐. 되돌릴 수 없는 삭제는 무엇이 남는지 적고 확인합니다', where: '항목 오른쪽 위 (좁은 패널은 늘 보임)' },
      { mark: g.icons.x, name: '제거·닫기', meaning: '여기서만 빠짐, 파일은 그대로', where: '태그, 목록, 창' },
      { mark: g.icons.play, name: '컴파일', meaning: 'PDF 만들기', where: '노트·원고 머리줄' },
      { mark: g.icons.share, name: '내보내기', meaning: '파일로 받기 (상자에서 위로 나가는 화살표)', where: '노트·원고' },
      { mark: g.icons.update, name: '받기', meaning: '새 버전을 받아 앱을 다시 시작 (흔한 다운로드 기호, 주황 점과 함께)', where: '레일 아래, 새 버전이 있을 때' },
      { mark: g.icons.comment, name: '코멘트 · 기록', meaning: '연구 내용(노트·PDF)에 말 남기기. 말풍선은 기록 묶음의 그림입니다', where: '오른쪽 레일, 왼쪽 사이드바 기록, 기록 탭' },
      { mark: g.icons.memo, name: '메모', meaning: '기록 종류: 프로젝트나 노트 옆에 적어 두는 것 (M 키)', where: '기록 줄 맨 앞, 기록 종류 고르기, 달력' },
      { mark: g.icons.todo, name: '할 일', meaning: '기록 종류: 할 것. 목록 모양(12/1, 그 전에는 빈 체크 상자). 끝내기는 카드 상단줄 오른쪽 ✓', where: '기록 카드 상단줄의 이름 앞, 입력란의 할 일 칩' },
      { mark: g.icons.ask, name: '질문', meaning: '기록 종류: 묻는 것 (말풍선 안 ?)', where: '기록 줄 맨 앞, 기록 종류 고르기' },
      { mark: g.icons.send, name: '지시', meaning: '기록 종류: 에이전트에게 보내는 일 (종이비행기)', where: '기록 줄 맨 앞, 기록 종류 고르기' },
      { mark: g.icons.feedback, name: '피드백', meaning: '앱 화면의 이 자리에 남긴 말 (피드백 모드, 피드백 모아 보기)', where: '상단바, 레일' },
      { mark: g.icons.panelLeft, name: '사이드바 여닫기', meaning: '여닫는 쪽을 채운 네모. 버튼은 그 패널 쪽 끝에', where: '상단바 양 끝' },
      { mark: g.icons.more, name: '더 보기', meaning: '자주 쓰지 않는 일 (서식 · PDF 보기 · 내보내기 · 삭제 …)', where: '노트 머리줄' },
      { mark: <>{g.icons.up}{g.icons.down}</>, name: '순서', meaning: '한 칸 앞·뒤로', where: '내보낼 저자' },
      { mark: g.icons.reopen, name: '다시 열기', meaning: '멈춘 노트를 진행으로, 끝낸 질문을 다시 대기로', where: '확인 항목 위젯, 기록' },
      { mark: g.icons.spark, name: '에이전트에게 보내기', meaning: '아직 대화가 없는 질문 · 지시를 설정과 상관없이 지금 이 컴퓨터의 Claude에게 보냄. 반짝이는 Claude가 하는 행동에만 씁니다', where: '기록 카드의 ⋯ 메뉴' },
      { mark: g.icons.server, name: '서버 화면 열기', meaning: '서버로 정한 다른 컴퓨터의 화면을 같은 창에서 열기. 닿아 있을 때만 보이고 귀퉁이에 초록 점(연결됨). 닿지 않으면 그 자리에 「오프라인 사본」', where: '상단바 오른쪽 묶음 맨 앞 (여러 기기로 쓰기가 켜져 있고 서버가 다른 컴퓨터일 때만)' },
      { mark: g.icons.server, name: '대화 도는 곳', meaning: '새 대화를 서버에서 돌릴지 이 컴퓨터에서 돌릴지 고르는 메뉴. 넓으면 「서버 ▾」 · 「이 컴퓨터 ▾」, 좁은 패널은 아이콘만', where: '에이전트 입력란 아이콘 줄의 모델 앞 (여러 기기로 쓰기가 켜져 있고 서버가 다른 컴퓨터일 때만, 12/2)' },
      { mark: g.icons.search, name: '검색', meaning: '앱 전체에서 이름으로 찾기 (/ 키)', where: '상단바 오른쪽' },
      { mark: g.icons.widen, name: '넓게 보기', meaning: '좁은 패널에서 보던 것을 앱 안의 넓은 화면으로 열기. 앱 안에서 가는 곳은 보통 대상 이름을 누릅니다', where: '오른쪽 사이드바의 에이전트 대화 · 기록 패널 머리줄(에이전트 대화 패널은 머리줄 제목을 눌러도 엶, 12/8), 대화의 고친 곳 (11/30)' },
      { mark: g.icons.external, name: '앱 밖으로', meaning: '브라우저나 다른 앱에서 열기 (상자 밖으로 나가는 화살표). 앱 안에서 가는 곳에는 쓰지 않습니다', where: '대화 기본정보의 PR 옆, 웹 주소 링크 끝 (11/30)' },
      { mark: g.icons.approve, name: '승인', meaning: '결과가 맞음', where: '폰의 작업 카드와 작업 보고서의 상단줄 오른쪽 (의견 보내기 다음)' },
      { mark: g.icons.comment, name: '의견 보내기', meaning: '결과 · 제안을 그대로 받지 않고 고칠 것 · 물을 것을 적어 돌려보냄 (12/1, 판단 카드의 행동 쌍 「의견 보내기 · 승인」)', where: '폰의 작업 카드와 작업 보고서의 상단줄 오른쪽, 작업 보고서 머리줄, 폰의 판단 카드 (12/1 전 이름 「반려」, 되돌림 화살표)' },
      { mark: <><span className="star-ico on">{g.icons.star}</span> <span className="star-ico">{g.icons.star}</span></>, name: '즐겨찾기', meaning: '먼저 보이게 하기 (찬 별) / 풀기 (빈 별)', where: '카드, 주제, 사람' },
    ],
  },
  {
    title: '기록 표시', note: '누르지 않는 표시입니다.',
    rows: [
      { mark: g.icons.check, name: '끝남·확인됨', meaning: '컴파일 성공, 개념노트 확인함, 피드백 승인함, 끝낸 할 일 (무채색). 연구 상태의 해결은 ✓가 아니라 청록 점', where: '컴파일 결과, 개념노트, 피드백, 달력' },
      { mark: '!', name: '오류', meaning: '실패함 (빨강). 이 뜻으로만 씁니다', where: '컴파일 결과' },
      { mark: g.icons.flag, name: '마감', meaning: '할 일의 마감 (주황, 사용자 차례)', where: '홈 달력, 기록 달력' },
      { mark: g.icons.unchecked, name: '확인 전', meaning: '개념노트를 아직 확인하지 않음', where: '개념노트' },
      { mark: '—', name: '공리·정의', meaning: '증명할 것이 없는 진술', where: '진술' },
      { mark: g.icons.pencil, name: '고침', meaning: '노트를 고친 기록', where: '홈 달력' },
      { mark: g.icons.swap, name: '상태 바꿈', meaning: '상태가 바뀐 기록', where: '홈 달력, 기록 달력' },
      { mark: '→ ›', name: '열기·옮기기', meaning: '그 화면으로 가기', where: '링크' },
      { mark: '∎', name: '증명 끝', meaning: '증명이 끝나는 곳', where: '개념노트 본문' },
      { mark: g.logo, name: '쓴 이 · 맡은 이 (이름 태그)', meaning: '에이전트는 회사 로고 + 이름(모델 이름은 가리키면 나옵니다), 사용자는 계정 사진 + 「나」 (12/1, 그 전에는 Claude만 회색 표시). 누르지 않음', where: '기록 카드 · 지시 카드의 하단줄, 딸린 답, 작업 보고서, 수정 검토, 문서 편집 이력, 흐름' },
      { mark: <span className="turn-dot" />, name: '사용자 차례 (에이전트가 물은 기록)', meaning: '에이전트가 물어 사용자의 답을 기다림 (주황 점, 노트 본문은 주황 칠)', where: '기록 줄, 노트 본문' },
      { mark: '2', name: '사용자 차례 수', meaning: '사용자가 볼 것이 몇 개인지 (주황 알약 하나의 모양)', where: '레일, 왼쪽 사이드바 기록 · 수정 검토, 피드백 필터, 기록 화면 위 줄의 「내 차례 n」, 라이브러리 점검' },
    ],
  },
]

export const COLOR_ROWS_EN: ColorRow[] = [
  { status: 'in-progress', color: 'Blue', name: 'In progress', meaning: 'Work being done', where: 'Notes, instructions, projects, statement proofs' },
  { status: 'blocked', color: 'Orange', name: 'Blocked', meaning: 'Waiting on something, back soon. The condition for restarting is written with it. Awaiting verdict on instructions uses the same color (named Awaiting verdict)', where: 'Notes, instructions, projects, statement proofs' },
  { status: 'stopped', color: 'Dark gray ring', name: 'Dropped', meaning: 'Work given up (not deleted). It is a hollow ring, so it is distinct even when color cannot be seen', where: 'Notes, instructions' },
  { status: 'solved', color: 'Teal', name: 'Solved', meaning: 'Finished ("Done" for projects and feedback). The ✓ mark is neutral, not this color', where: 'Notes, instructions, projects, statements' },
  { status: 'none', color: 'Light gray', name: 'No proof work', meaning: 'A statement with no proof attached yet', where: 'Statements' },
  { token: '--s-progress', color: 'Blue', name: 'New', meaning: 'The dot on news the user has not opened and on items seen for the first time. The same blue as In progress, used only in lists that never show things in progress (11/23)', where: 'New news in the bell, new papers in Networking, new suggestions on the rail\'s Networking button' },
  { token: '--s-blocked', color: 'Orange', name: 'User\'s turn', meaning: 'Something for the user to answer or review. Marks waiting on an agent\'s answer or handling are gray', where: 'Rail badge, Needs review on Home, Needs review in Feedback, what the user needs to answer at the top of Records, library Check, deadline ⚑' },
  { token: '--s-connected', color: 'Green', name: 'Connected', meaning: 'This computer reaches the server computer. Used only for the server connection; the dot is gone while not known, reconnecting or offline (user decision 11/30, the seventh meaningful color)', where: 'Dot at the top right of the server icon in the top bar' },
  { token: '--s-caution', color: 'Amber', name: 'Caution', meaning: 'Not for the user to answer now, but worth knowing: stale, different, split, or a warning. Kept apart from orange (user\'s turn, blocked) (11/27)', where: 'Stalled conversations, device version differs, split verdicts in the group room, stale rules, sync warnings, uncommitted file dots, previous PDF result, warning boxes, the dot for notes not moved and for error rows on the work board (11/29)' },
  { token: '--text-2', color: 'Gray', name: 'Agent\'s turn and handling state', meaning: 'Things waiting on an agent\'s answer or handling, and feedback handling states', where: 'Questions waiting on an agent, feedback state tags, ✓ done and reviewed' },
  { token: '--primary', color: 'Black (the accent color in Settings)', name: 'Primary button and selection', meaning: 'The single most important button on the screen, and what is selected now', where: 'All screens' },
  { token: '--danger', color: 'Red', name: 'Delete and error', meaning: 'Gone once deleted, or failed (!)', where: 'Delete confirmation, compile errors, this compile failed' },
  { token: '--focus-line', color: 'Yellow', name: 'Where the user is pointing now', meaning: 'The line or PDF spot the user just moved to, highlights', where: 'Manuscripts, PDFs, Home calendar' },
  { token: '--proj-1', color: 'Various colors', name: 'Project marker', meaning: 'A different color per project (not a status)', where: 'Home calendar' },
  { token: '--banner-bg', color: 'Yellow', name: 'Sample mode', meaning: 'The user is looking at the sample research for development', where: 'Banner at the very top' },
]

export const SYMBOL_GROUPS_EN = (g: { icons: Record<'pencil' | 'trash' | 'play' | 'share' | 'update' | 'comment' | 'approve' | 'memo' | 'feedback' | 'panelLeft' | 'more' | 'reopen' | 'search' | 'server' | 'plus' | 'x' | 'up' | 'down' | 'todo' | 'ask' | 'send' | 'spark' | 'star' | 'check' | 'unchecked' | 'flag' | 'swap' | 'compose' | 'widen' | 'external', ReactNode>; logo: ReactNode }): { title: string; note: string; rows: SymbolRow[] }[] => [
  {
    title: 'Actions', note: 'Always neutral. One name and one symbol per action.',
    rows: [
      { mark: g.icons.plus, name: 'Add', meaning: 'Create or insert something new', where: 'Every list' },
      { mark: g.icons.compose, name: 'New conversation', meaning: 'Open a new agent conversation in the picked target (a project or app development). Unlike the edit pencil, the pencil sits over a square', where: 'Header row of the Agents conversation list' },
      { mark: g.icons.pencil, name: 'Edit', meaning: 'Open the item\'s input', where: 'Item top right (always shown in narrow panels)' },
      { mark: g.icons.trash, name: 'Delete', meaning: 'Gone. A delete that cannot be undone says what stays and asks for confirmation', where: 'Item top right (always shown in narrow panels)' },
      { mark: g.icons.x, name: 'Remove/Close', meaning: 'Taken out only here; the file stays', where: 'Tags, lists, dialogs' },
      { mark: g.icons.play, name: 'Compile', meaning: 'Make the PDF', where: 'Note and manuscript header row' },
      { mark: g.icons.share, name: 'Export', meaning: 'Save as a file (arrow leaving a box)', where: 'Notes and manuscripts' },
      { mark: g.icons.update, name: 'Download', meaning: 'Get the new version and restart the app (the usual download symbol, with an orange dot)', where: 'Bottom of the rail, when a new version is out' },
      { mark: g.icons.comment, name: 'Comment · Records', meaning: 'Leave a remark on research content (notes, PDFs). The speech bubble is the picture for records as a whole', where: 'Right rail, Records in the left sidebar, Records tab' },
      { mark: g.icons.memo, name: 'Memo', meaning: 'Record kind: something jotted next to a project or note (M key)', where: 'Start of a record row, record kind picker, calendar' },
      { mark: g.icons.todo, name: 'To-do', meaning: 'Record kind: something to do. A list shape (12/1; an empty checkbox before). Finish it with the check at the right of the card\'s top row', where: 'Before the name in a record card\'s top row, the to-do chip of the input' },
      { mark: g.icons.ask, name: 'Question', meaning: 'Record kind: something the user asks (? in a speech bubble)', where: 'Start of a record row, record kind picker' },
      { mark: g.icons.send, name: 'Instruction', meaning: 'Record kind: work sent to an agent (paper plane)', where: 'Start of a record row, record kind picker' },
      { mark: g.icons.feedback, name: 'Feedback', meaning: 'A remark left on this spot of the app screen (feedback mode, feedback overview)', where: 'Top bar, rail' },
      { mark: g.icons.panelLeft, name: 'Toggle sidebar', meaning: 'A box with the side that opens filled in. The button sits at that side\'s end', where: 'Both ends of the top bar' },
      { mark: g.icons.more, name: 'More', meaning: 'Less frequent actions (template · View PDF · Export · Delete …)', where: 'Note header row' },
      { mark: <>{g.icons.up}{g.icons.down}</>, name: 'Order', meaning: 'Move one place up or down', where: 'Authors to export' },
      { mark: g.icons.reopen, name: 'Reopen', meaning: 'A blocked note back to In progress, a finished question back to waiting', where: 'Work panel, Records' },
      { mark: g.icons.spark, name: 'Send to agent', meaning: 'Send a question or instruction with no conversation yet to Claude on this computer now, whatever the setting. Sparkles are used only for things Claude does', where: 'The ⋯ menu of a record card' },
      { mark: g.icons.server, name: 'Open server screen', meaning: 'Open the screen of the other computer set as the server, in the same window. Shown only while it is reachable, with a green dot (connected) on its corner; out of reach, "Offline copy" shows there instead', where: 'Front of the top bar\'s right group (only while Use on several devices is on and the server is another computer)' },
      { mark: g.icons.server, name: 'Where the chat runs', meaning: 'A menu to run a new chat on the server or on this computer. "Server ▾" or "This computer ▾" when wide, the icon only in a narrow panel', where: 'Before the model in the agent input\'s icon row (only while Use on several devices is on and the server is another computer, 12/2)' },
      { mark: g.icons.search, name: 'Search', meaning: 'Find by name across the whole app (/ key)', where: 'Right of the top bar' },
      { mark: g.icons.widen, name: 'Open wide', meaning: 'Open what a narrow panel shows on a wider screen inside the app. To go somewhere inside the app the user usually clicks its name', where: 'Header of the agent conversation and Records panels in the right sidebar, a conversation\'s edits (11/30)' },
      { mark: g.icons.external, name: 'Leave the app', meaning: 'Open in the browser or another app (an arrow leaving a box). Never used for places inside the app', where: 'Next to the PR in a conversation\'s basic info, at the end of web links (11/30)' },
      { mark: g.icons.approve, name: 'Approve', meaning: 'The result is right', where: 'Top row of instruction cards in Records (after Send comment)' },
      { mark: g.icons.comment, name: 'Send comment', meaning: 'Do not take the result or proposal as is: write what to change or ask and send it back (12/1, the pair "Send comment · Approve" on decision cards)', where: 'Top row of instruction cards in Records, header of a task report, decision cards on the phone (before 12/1 "Revise" with a back arrow)' },
      { mark: <><span className="star-ico on">{g.icons.star}</span> <span className="star-ico">{g.icons.star}</span></>, name: 'Favorite', meaning: 'Show first (filled star) / unset (empty star)', where: 'Cards, topics, people' },
    ],
  },
  {
    title: 'Record marks', note: 'Marks that are not clicked.',
    rows: [
      { mark: g.icons.check, name: 'Done and reviewed', meaning: 'Compile succeeded, concept note reviewed, feedback approved, to-do finished (neutral). Solved as a research status is a teal dot, not ✓', where: 'Compile result, concept notes, feedback, calendar' },
      { mark: '!', name: 'Error', meaning: 'Failed (red). Used only for this', where: 'Compile result' },
      { mark: g.icons.flag, name: 'Deadline', meaning: 'A to-do\'s deadline (orange, the user\'s turn)', where: 'Home calendar, Records calendar' },
      { mark: g.icons.unchecked, name: 'Not reviewed', meaning: 'A concept note not reviewed yet', where: 'Concept notes' },
      { mark: '—', name: 'Axiom/definition', meaning: 'A statement with nothing to prove', where: 'Statements' },
      { mark: g.icons.pencil, name: 'Edited', meaning: 'A record that a note was edited', where: 'Home calendar' },
      { mark: g.icons.swap, name: 'Status changed', meaning: 'A record that a status changed', where: 'Home calendar, Records calendar' },
      { mark: '→ ›', name: 'Open/go', meaning: 'Go to that screen', where: 'Links' },
      { mark: '∎', name: 'End of proof', meaning: 'Where a proof ends', where: 'Concept note body' },
      { mark: g.logo, name: 'Author and assignee (name tag)', meaning: 'An agent shows its company logo + name (hover for the model name); the user shows their account picture + "Me" (12/1; before, only Claude had a grey mark). Not clickable', where: 'Bottom row of record and instruction cards, hanging answers, task reports, change review, note history, flows' },
      { mark: <span className="turn-dot" />, name: 'User\'s turn (agent question)', meaning: 'An agent asked and waits for the user\'s answer (orange dot; orange paint in the note body)', where: 'Record rows, note body' },
      { mark: '2', name: 'User\'s-turn count', meaning: 'How many things the user needs to look at (always one orange pill shape)', where: 'Rail, Records and Edit review in the left sidebar, feedback filter, "Your turn n" in the top row of Records, library Check' },
    ],
  },
]
