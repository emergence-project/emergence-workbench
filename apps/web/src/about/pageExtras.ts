import type { AboutPart } from './types'

// 소개 쪽마다 실제 화면으로 가는 단추(open)와 아직 없는 것(left). 쪽의 이름 · 차례 · 설명 · 절 목록은 docs/about/index.yaml에 있다.
// 한국어(ko)와 영어(en)는 같은 모양으로 함께 고친다.

type Extra = Pick<AboutPart, 'open' | 'left'>

/** 쪽 id → 두 언어 */
export const PAGE_EXTRAS: Record<string, { ko: Extra; en: Extra }> = {
  'f-library': {
    ko: {
      open: [{ label: '지식 열기', to: { page: 'library' } }, { label: '지식 지도 열기', to: { page: 'kmap' } }],
      left: ['교과서·강의 장별 노트(48개)와 논문 노트는 나중에 옮깁니다.', '개념노트 그림(tikz, 양자 회로)과 손그림 붙이기, LaTeX 내보내기는 개념노트 작업의 다음 단계입니다.', '라이브러리를 여럿이 함께 쓰게 되면 메모마다 작성자 · 공개 범위 칸을 둡니다. 모두가 볼 기록(고칠 곳 · 열린 질문)은 라이브러리 메모에, 사용자만 볼 메모 · 할 일은 개인 저장소에 개념 ID로 두고 앱이 함께 보여 줍니다.', '사용자는 아직 코멘트를 노트로 끌어오지 못합니다.', '앱은 아직 Zotero와 연결하지 못합니다.'],
    },
    en: {
      open: [{ label: 'Open Knowledge', to: { page: 'library' } }, { label: 'Open knowledge map', to: { page: 'kmap' } }],
      left: ['Chapter notes for textbooks and lectures (48) and paper notes will be moved later.', 'Figures in concept notes (tikz, quantum circuits), attaching hand drawings, and LaTeX export are the next step for concept notes.', 'When several people share a library, each memo gets an author and visibility field. Records for every reader (corrections, open questions) stay in the library memo; personal memos and to-dos go in the user\'s personal repository under the concept ID, and the app shows both together.', 'The user cannot pull comments into notes yet.', 'The app cannot connect to Zotero yet.'],
    },
  },
  'f-project': {
    ko: {
      left: ['노트 편집기에는 아직 \\ref 자동완성과 그림 끌어다 넣기가 없습니다. [@ 인용 찾기는 있습니다.'],
    },
    en: {
      left: ['The note editor does not have \\ref autocomplete or dragging in figures yet. It has [@ citation search.'],
    },
  },
  'f-network': {
    ko: {
      open: [{ label: '네트워킹 열기', to: { page: 'network' } }],
      left: ['공동 연구자들의 arXiv 새 논문 모아 보기는 나중입니다.'],
    },
    en: {
      open: [{ label: 'Open Networking', to: { page: 'network' } }],
      left: ['Collecting new arXiv papers by the people the user researches with comes later.'],
    },
  },
  'f-agents': {
    ko: {
      open: [{ label: '에이전트', to: { page: 'agent' } }],
      left: ['에이전트가 고친 것을 하나씩 확인하고 되돌리는 이력 화면은 아직입니다.'],
    },
    en: {
      open: [{ label: 'Agents', to: { page: 'agent' } }],
      left: ['A history screen to review and undo each change an agent made is not there yet.'],
    },
  },
  'f-app': {
    ko: {
      open: [{ label: '홈 열기', to: { page: 'home' } }, { label: '설정 열기', to: { page: 'settings' } }],
      left: ['할 일 마감은 구글 캘린더에 바로 쓰지 않고 파일로 내보내 가져옵니다(쓰기 권한은 민감한 권한이라).', '구글 캘린더는 iCal 주소로 읽기만 합니다. 일정을 만들고 고치는 것은 구글 캘린더에서 합니다.'],
    },
    en: {
      open: [{ label: 'Open Home', to: { page: 'home' } }, { label: 'Open Settings', to: { page: 'settings' } }],
      left: ['To-do deadlines are not written to Google Calendar directly; they are exported as a file and imported (write access is a sensitive scope).', 'Google Calendar is read only, through its iCal address. Create and edit events in Google Calendar itself.'],
    },
  },
  'f-ext': {
    ko: {
      open: [{ label: '피드백 모아 보기 열기', to: { page: 'feedback' } }],
    },
    en: {
      open: [{ label: 'Open feedback overview', to: { page: 'feedback' } }],
    },
  },
}
