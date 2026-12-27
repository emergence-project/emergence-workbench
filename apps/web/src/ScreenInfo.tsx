// 문서가 없는 화면의 정보 칸 (12/27 사용자 승인 시안 right-rail-v3 「에이전트 아래 정보도 공통으로」): 이 화면이 무엇인지와 소개로 가는 링크.
// 문서의 정보 칸과 같은 「기본정보」 부품(DocInfo.tsx)을 쓴다
import { BasicInfo, InfoFacts } from './DocInfo'
import { t } from './i18n'
import { TextButton } from './parts/Button'
import { RAIL_INFO } from './railButtons'
import type { Route } from './router'

/** 화면마다 [요약, 소개 절의 키]. 자세한 설명의 정본은 소개다: 여기에는 한 문장만 적는다 */
export const SCREENS: Record<Route['page'], [summary: string, about: string]> = {
  home: [t('모든 프로젝트와 지금 볼 것을 한자리에서 봅니다.', 'See every project and what needs you now in one place.'), 'home/project-list'],
  about: [t('이 앱이 무엇이고 왜 그런지 적은 글입니다.', 'What this app is, and why.'), 'settings/app-docs'],
  docs: [t('소개 · 명세 · 지침처럼 앱을 설명하는 글을 읽고 고칩니다.', 'Read and edit the documents about the app: About, specs and guides.'), 'settings/app-docs'],
  settings: [t('앱을 이 컴퓨터에서 어떻게 쓸지 정합니다. 화면 · 에이전트 · 기능 · 업데이트가 여기에 있습니다.', 'Choose how the app works on this computer: display, agents, features and updates.'), 'layout/settings'],
  network: [t('연구에서 만나는 사람과 그들의 논문을 봅니다.', 'See the people you meet in research and their papers.'), 'network/people'],
  feedback: [t('앱에 남긴 피드백과 그 처리를 모아 봅니다.', 'See the feedback left on the app and how it was handled.'), 'feedback/overview'],
  account: [t('GitHub · 구글처럼 내 작업 정보를 다루는 연결을 정합니다.', 'Set up the connections that hold your work, such as GitHub and Google.'), 'settings/account'],
  agent: [t('프로젝트마다 맡긴 대화를 열고 새 대화를 시작합니다.', 'Open the conversations of each project and start a new one.'), 'agents/agent-conversations'],
  turns: [t('모든 프로젝트에서 나를 기다리는 것을 봅니다.', 'See what waits for you in every project.'), 'common/notices'],
  manage: [t('설정과 앱 수정으로 갑니다.', 'Go to settings and app fixes.'), 'settings/phone'],
  shelves: [t('지식 · 논문 · 작업물로 갑니다.', 'Go to knowledge, papers and outputs.'), 'settings/phone'],
  memos: [t('프로젝트에 속하지 않는 메모를 읽고 고칩니다.', 'Read and edit memos that belong to no project.'), 'home/home-widgets'],
  start: [t('로그인 · 폴더 · 첫 질문까지 처음 준비를 합니다.', 'Get ready: sign in, folders and the first question.'), 'home/start-cards'],
  repos: [t('프로젝트의 저장소와 그 상태를 봅니다.', 'See the repositories of the projects and their state.'), 'project/sync'],
  projects: [t('프로젝트를 골라 주제와 기록을 봅니다.', 'Pick a project to see its topics and records.'), 'settings/phone'],
  review: [t('에이전트가 고친 개념노트를 검토합니다.', 'Review the concept notes that agents edited.'), 'knowledge/suggestions'],
  shelf: [t('라이브러리의 논문과 책을 찾고 읽습니다.', 'Find and read the papers and books of the library.'), 'reading/paper-library'],
  figures: [t('노트에서 함께 쓰는 그림과 작업물을 모읍니다.', 'Keep the figures and outputs that notes share.'), 'reading/figure-library'],
  library: [t('여러 프로젝트가 함께 쓰는 개념노트를 모읍니다.', 'Keep the concept notes that projects share.'), 'knowledge/finding'],
  kmap: [t('개념노트 사이의 링크를 그림으로 봅니다.', 'See the links between concept notes as a map.'), 'knowledge/map'],
  study: [t('책과 강의의 장을 개념노트와 이어 공부합니다.', 'Study the chapters of books and lectures with concept notes.'), 'ext-features/study'],
  concept: [t('여러 프로젝트가 함께 쓰는 개념노트입니다.', 'A concept note that projects share.'), 'knowledge/reading-and-editing'],
  paper: [t('이 프로젝트가 인용하는 논문입니다.', 'A paper this project cites.'), 'reading/reading-papers'],
  overview: [t('이 프로젝트의 지금 상태와 다음에 볼 것입니다.', 'The state of this project and what to look at next.'), 'project/overview'],
  map: [t('진술과 노트가 어떻게 이어지는지 봅니다.', 'See how statements and notes connect.'), 'notes/map'],
  todo: [t('이 프로젝트의 할 일입니다.', 'The to-dos of this project.'), 'common/work-and-records'],
  records: [t('이 프로젝트의 메모 · 할 일 · 질문과 그 답입니다.', 'The memos, to-dos and questions of this project, with their answers.'), 'common/work-and-records'],
  tasks: [t('에이전트에게 맡긴 작업과 그 결과입니다.', 'The tasks handed to agents and their results.'), 'common/work-and-records'],
  'agent-home': [t('이 프로젝트의 대화와 맡긴 일을 봅니다.', 'See the conversations and the handed-over work of this project.'), 'agents/agent-conversations'],
  'agent-chats': [t('이 프로젝트의 대화를 모두 봅니다.', 'See every conversation of this project.'), 'agents/conversation-list'],
  edits: [t('에이전트가 고친 곳과 내 문단에 대한 제안을 검토합니다.', 'Review what agents changed and suggested in your paragraphs.'), 'common/edits'],
  problems: [t('질문마다 주장과 시도를 이어 본 옛 기록입니다.', 'An older record of the claims and attempts of each question.'), 'ext-features/flow'],
  info: [t('이 프로젝트의 목표 · 저장소 · 태그입니다.', 'The goals, repository and tags of this project.'), 'project/project-info'],
  agents: [t('에이전트가 이 프로젝트에서 지키는 규칙입니다.', 'The rules agents follow in this project.'), 'project/rules'],
  status: [t('이 프로젝트의 현황 글입니다.', 'The status text of this project.'), 'project/status'],
  changes: [t('이 프로젝트에서 바뀐 것을 날짜마다 봅니다.', 'See what changed in this project, day by day.'), 'project/changes'],
  repo: [t('이 프로젝트의 저장소와 동기화 상태입니다.', 'The repository of this project and its sync state.'), 'project/sync'],
  files: [t('이 프로젝트의 저장소에 있는 파일입니다.', 'The files in the repository of this project.'), 'project/files'],
  outputs: [t('이 프로젝트에서 나온 그림 · 표 · 파일입니다.', 'The figures, tables and files made in this project.'), 'project/outputs'],
  output: [t('이 프로젝트에서 나온 작업물입니다.', 'An output made in this project.'), 'project/outputs'],
  verification: [t('노트의 정리와 정의가 기계로 확인됐는지 봅니다.', 'See whether the theorems and definitions of notes are machine-checked.'), 'ext-features/verification'],
  notes: [t('이 프로젝트의 원고와 노트입니다.', 'The manuscripts and notes of this project.'), 'notes/manuscript-screen'],
  concepts: [t('이 프로젝트가 쓰는 개념노트입니다.', 'The concept notes this project uses.'), 'knowledge/reading-and-editing'],
  papers: [t('이 프로젝트가 인용하는 논문입니다.', 'The papers this project cites.'), 'reading/reference-materials'],
  statement: [t('이 프로젝트가 다루는 진술과 그 증명입니다.', 'A statement of this project and its proof.'), 'common/statements'],
  log: [t('날짜마다 남긴 일지입니다.', 'The journal, day by day.'), 'common/work-and-records'],
  doc: [t('저장소에 있는 글입니다.', 'A document in the repository.'), 'project/files'],
  file: [t('저장소에 있는 파일입니다.', 'A file in the repository.'), 'project/files'],
  part: [t('이 프로젝트의 노트나 원고의 한 부분입니다.', 'A note or a part of a manuscript of this project.'), 'notes/note-screen'],
  topic: [t('한 주제에 모은 노트와 기록입니다.', 'The notes and records of one topic.'), 'notes/topic-screen'],
  task: [t('에이전트에게 맡긴 작업 하나입니다.', 'One task handed to an agent.'), 'common/work-and-records'],
}

/** 머리줄 「정보」까지 둔 한 칸 (머리줄이 없는 사이드바에서) */
export function ScreenInfoPane(props: Parameters<typeof ScreenInfo>[0]) {
  return <>
    <div className="rs-head rs-name" data-ui="오른쪽 사이드바 머리줄"><span className="rs-name-t">{RAIL_INFO}</span></div>
    <div className="rs-scroll"><ScreenInfo {...props} /></div>
  </>
}

/** name은 상단바 · 탭에 보이는 그 화면의 이름 */
export function ScreenInfo({ page, name }: { page: Route['page']; name?: string }) {
  const [summary, about] = SCREENS[page]
  return (
    <div className="note-info" data-ui="화면 정보">
      <BasicInfo name={name} kind={t('앱 화면', 'App screen')} summary={summary} />
      <InfoFacts label={t('설명', 'More')} ui="화면 설명" rows={[['소개', t('소개', 'About'), <TextButton key="about" href={`#/about/${about}`}>{t('소개에서 보기 ›', 'Read in About ›')}</TextButton>]]} />
    </div>
  )
}
