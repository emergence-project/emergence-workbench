import { QueryClient, type QueryKey } from '@tanstack/react-query'
import type { WorkbenchEvent } from './api'
import { LIBRARY_RID, studyPlaceOf } from '@rw/core'
import { APP_RID } from './api/agentChats'

/**
 * 화면 캐시 (2026-10-15 종합 검토 묶음 H, TanStack Query).
 * 자료마다 키를 두고, 서버의 파일 알림(WorkbenchEvent)은 그 알림이 바꾸는 자료의 키만 다시 받게 한다(invalidationKeys).
 * 서버가 바뀔 때마다 알려 주므로 받은 자료는 알림이 올 때까지 그대로 쓴다(staleTime 무한, 창 초점에 다시 받지 않음).
 * 아직 옮기지 않은 화면(노트 · 블록 편집, 규칙 파일, 저장소 상태, 고침 하나의 검토)은 예전처럼 version(App.tsx)이 오를 때 다시 받는다.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: Infinity, gcTime: 10 * 60_000, refetchOnWindowFocus: false, refetchOnReconnect: false, retry: false },
  },
})

/** 자료의 키. 프로젝트 자료는 ['project', rid, 이름 …] */
export const qk = {
  researches: ['researches'] as const,
  library: ['library'] as const,
  /** 라이브러리 맨 위의 운영 문서: 목록과 글 하나 */
  libraryPlaces: ['library', 'places'] as const,
  libraryDocs: ['library', 'docs'] as const,
  libraryDoc: (file: string) => ['library', 'docs', file] as const,
  project: (rid: string) => ['project', rid] as const,
  summary: (rid: string) => ['project', rid, 'summary'] as const,
  notes: (rid: string) => ['project', rid, 'notes'] as const,
  /** 기댄 글이 바뀐 「확인함」 노트 (명세 156): 노트와 개념노트가 바뀌면 다시 센다 */
  noteLeans: (rid: string) => ['note-leans', rid] as const,
  noteLeansAll: ['note-leans'] as const,
  /** 노트에 있는 블록 (명세 123): 노트가 바뀌면 끼워 넣은 곳도 다시 그린다 */
  blocks: (rid: string) => ['project', rid, 'blocks'] as const,
  /** 기계 검증의 목록 (명세 123): 노트와 작업에서 만든다 */
  verification: (rid: string) => ['project', rid, 'verification'] as const,
  /** 모든 프로젝트의 블록 (빈 프로젝트 이름: 확장을 끄면 함께 지운다) */
  verificationAll: ['project', '', 'verification'] as const,
  /** 라이브러리와 짝인 저장소 */
  verificationPair: ['project', '', 'verification', 'pair'] as const,
  verificationCheck: (rid: string) => ['project', rid, 'verification', 'check'] as const,
  verificationApproved: (rid: string, task: string, claim: string) => ['project', rid, 'verification', 'approved', task, claim] as const,
  topics: (rid: string) => ['project', rid, 'topics'] as const,
  manuscripts: (rid: string) => ['project', rid, 'manuscripts'] as const,
  journal: (rid: string, days: number) => ['project', rid, 'journal', days] as const,
  sync: (rid: string) => ['project', rid, 'sync'] as const,
  /** 프로젝트 정보: research.yaml sources · 작업 목록 · 검토 문서 */
  info: (rid: string) => ['project', rid, 'info'] as const,
  materials: (rid: string) => ['project', rid, 'materials'] as const,
  /** 작업물 (workbench/outputs/, 12/2) */
  outputs: (rid: string) => ['project', rid, 'outputs'] as const,
  /** 작업물 탭의 글 · 표 (outputs 아래라 함께 다시 받는다). at: 판 */
  outputDrawing: (rid: string, id: string, at: string) => ['project', rid, 'outputs', id, 'drawing', at] as const,
  outputText: (rid: string, id: string, at: string) => ['project', rid, 'outputs', id, at] as const,
  /** 에이전트 › 작업물 받은편지함: 모든 프로젝트의 기다림 작업물 (12/8). 어느 프로젝트의 작업물 · 근거가 바뀌어도 다시 받는다 */
  outputsInbox: ['outputs-inbox'] as const,
  /** 라이브러리 › 작업물 › 프로젝트: 모든 프로젝트의 그림 형식 작업물 (12/9). 작업물이나 공용 그림(figures.yaml의 from)이 바뀌면 다시 받는다 */
  figureOutputs: ['figure-outputs'] as const,
  /** 기록 글 속 저장소 경로 하나 (찾기만 · 내용까지) */
  repoFile: (rid: string, path: string, body: boolean) => ['project', rid, 'file', path, body] as const,
  /** 노트에 적힌 커밋 번호 가운데 GitHub에서 열리는 것 */
  repoCommits: (rid: string, shas: string) => ['project', rid, 'commits', shas] as const,
  /** 기록 글 속 저장소 경로 전부: 노트 · 블록 · sources 파일이 바뀌면 다시 찾는다 */
  repoFiles: (rid: string) => ['project', rid, 'file'] as const,
  /** 지침 파일의 목록 · 하나 (명세 126). repoFiles 아래라 workbench/rules/가 바뀌면 함께 다시 받는다 */
  guides: (rid: string) => ['project', rid, 'file', '', 'guides'] as const,
  guide: (rid: string, path: string) => ['project', rid, 'file', '', 'guide', path] as const,
  /** 운영 문서의 목록 (명세 158). repoFiles 아래라 노트 알림에 함께 다시 받는다 */
  operatingDocs: (rid: string) => ['project', rid, 'file', '', 'operating'] as const,
  /** 프로젝트 정보 › 파일의 목록 (repoFiles 아래라 노트 · sources가 바뀌면 함께 다시 받는다) */
  repoTree: (rid: string) => ['project', rid, 'file', ''] as const,
  /** 저장소 상태(브랜치 · GitHub와 같은지 · 커밋 안 한 변경): 현황의 동기화 줄과 저장소 표가 함께 읽는다 */
  repo: (rid: string) => ['project', rid, 'repo'] as const,
  /** 맡긴 일 (workbench/tasks/*.md) */
  tasks: (rid: string) => ['project', rid, 'tasks'] as const,
  /** 형식 2 작업의 실행 기록 · 지문 비교 (명세 107). tasks 아래라 작업 알림이 오면 함께 다시 받는다 */
  taskRuns: (rid: string, id: string) => ['project', rid, 'tasks', id, 'runs'] as const,
  taskAttempts: (rid: string, id: string) => ['project', rid, 'tasks', id, 'attempts'] as const,
  taskMarks: (rid: string, id: string, hash: string) => ['project', rid, 'tasks', id, 'marks', hash] as const,
  /** 노트의 출처 링크에서 계산하는 것 (명세 109): 작업의 주장이 든 노트 · 노트의 절 · 링크의 상태. 노트나 작업이 바뀌면 모두 다시 받는다 */
  claimLinks: (rid: string) => ['project', rid, 'claim-links'] as const,
  claimNotes: (rid: string, task: string) => ['project', rid, 'claim-links', 'task', task] as const,
  noteSections: (rid: string, file: string) => ['project', rid, 'claim-links', 'sections', file] as const,
  noteClaims: (rid: string, file: string) => ['project', rid, 'claim-links', 'note', file] as const,
  /** STATUS.md와 같은 현황 글: 프로젝트의 거의 모든 파일에서 뽑으므로 그 프로젝트의 알림마다 다시 받는다 */
  status: (rid: string) => ['project', rid, 'status'] as const,
  /** 변경사항 (프로젝트 정보 › 변경사항 · 홈 카드의 수): 저장소의 거의 모든 파일에서 뽑으므로 현황처럼 그 프로젝트의 알림마다 다시 받는다 */
  changes: (rid: string) => ['project', rid, 'changes'] as const,
  changesCount: (rid: string) => ['project', rid, 'changes', 'count'] as const,
  /** 에이전트가 덮어쓰기 전의 사본: 변경사항 키 아래에 두어 파일이 바뀌면 함께 */
  writeCopies: (rid: string) => ['project', rid, 'changes', 'copies'] as const,
  /** 주제 카드와 그 수: 주제 키 아래에 두어 주제를 다시 받을 때 함께 */
  topicsOverview: (rid: string) => ['project', rid, 'topics', 'overview'] as const,
  /** 지운 노트: 노트 키 아래에 두어 노트를 다시 받을 때 함께 */
  noteTrash: (rid: string) => ['project', rid, 'notes', 'trash'] as const,
  /** 에이전트 고침 검토 목록. scope = 프로젝트 id 또는 library */
  agentEdits: (scope: string) => ['agent-edits', scope] as const,
  /** 노트를 만든 대화와 댓글로 연 대화 (댓글의 처음 받을 대화) */
  noteChats: (scope: string, key: string) => ['agent-edits', scope, 'note-chats', key] as const,
  /** 노트 하나의 검토 (오른쪽 「수정 검토」 칸과 본문): 목록 키 아래라 목록과 함께 다시 받는다 */
  agentEditReview: (scope: string, key: string) => ['agent-edits', scope, 'review', key] as const,
  /** 검토하는 노트의 본문 (왼쪽 「수정 검토」 화면이 문단을 떼어 보인다): 목록 키 아래라 정하거나 노트가 바뀌면 함께 다시 받는다 */
  agentEditText: (scope: string, key: string) => ['agent-edits', scope, 'text', key] as const,
  /** 바뀐 곳에서 주고받은 말이 든 노트 기록: 기록 키 아래라 기록이 바뀌면 함께 다시 받는다 */
  editTalk: (rid: string, target: string) => ['project', rid, 'records', 'edit-talk', target] as const,
  /** 문제와 시도 나무 (workbench/problems/). 문제 하나는 그 아래 키 */
  problems: (rid: string) => ['project', rid, 'problems'] as const,
  problem: (rid: string, id: string) => ['project', rid, 'problems', id] as const,
  /** 예외 기록 (workbench/problems/_exceptions/). 흐름 키 아래라 흐름 파일 알림에 함께 다시 읽는다 (밑줄로 시작해 흐름 id와 겹치지 않는다) */
  problemExceptions: (rid: string) => ['project', rid, 'problems', '_exceptions'] as const,
  /** 프로젝트와 모든 노트의 기록 (workbench/comments/). 인용 위치를 노트에서 다시 찾으므로 노트가 바뀌어도 다시 받는다 */
  records: (rid: string) => ['project', rid, 'records'] as const,
  /** 기록 올리기의 마지막 결과 (기록 탭 맨 위 줄 · 실패 알림). 서버가 실패가 생기거나 풀릴 때 records-publish로 알린다 */
  recordsPublish: (rid: string) => ['project', rid, 'records-publish'] as const,
  /** 안 올린 기록 파일 (git): 올리기 결과 키 아래에 두어 그 알림 때 함께. 기록 · 일지 파일이 바뀌면 이것만 */
  recordsUnpublished: (rid: string) => ['project', rid, 'records-publish', 'unpublished'] as const,
  papers: ['papers'] as const,
  /** 앱 폴더와 이 컴퓨터의 작업 폴더 (설정 › 앱 기본정보). 파일 알림과 상관없어 화면을 열 때마다 다시 받는다 */
  appFolders: ['app-folders'] as const,
  /** 이 화면에서 터미널을 쓸 수 있는지 (이 컴퓨터에서 연 화면만) */
  terminal: ['terminal'] as const,
  /** 열려 있는 셸 (알림이 없어 셸을 잇거나 끝낼 때와 목록을 펼칠 때 다시 받는다) */
  terminalShells: ['terminal-shells'] as const,
  /** 에이전트 대화 (앱 설정 폴더, 연구 저장소 밖). 지금 작업 상태(agentWork)는 모든 프로젝트 것 */
  /** 대화 서버 상태 (새 대화의 서버 | 이 맥 고르기) */
  chatPlace: ['chat-place'] as const,
  /** 고를 수 있는 클라우드 (명세 154) */
  clouds: (here: boolean) => ['chat-clouds', here] as const,
  agentChats: ['agent-chats'] as const,
  /** 대화 목록 (rid가 없으면 모든 프로젝트) · 대화 하나 */
  agentChatLists: ['agent-chats', 'list'] as const,
  agentChatList: (rid?: string, also = false) => (also ? ['agent-chats', 'list', rid ?? '*', 'also'] : ['agent-chats', 'list', rid ?? '*']) as readonly string[],
  /** 중앙 대화와 하위 대화 (목록 키 아래라 대화가 바뀌면 함께 다시 받는다) */
  agentCentral: ['agent-chats', 'list', 'central'] as const,
  agentChat: (id: string) => ['agent-chats', 'one', id] as const,
  /** 긴 대화에서 잘린 앞줄. n(잘린 수)이 늘 때만 다시 받는다 */
  agentChatOlder: (id: string, n: number) => ['agent-chat-older', id, n] as const,
  /** 대화가 만들었거나 말한 PR. seen = 글에 나온 번호: 새 번호가 나올 때 다시 받는다. 도는 대화의 알림마다 받지는 않는다 */
  agentChatPrs: (id: string, seen: string) => ['agent-chat-prs', id, seen] as const,
  /** 지난 대화의 글에서 찾기. agent-chats 아래가 아니다: 도는 대화의 알림마다 모든 대화를 다시 뒤지지 않게 */
  agentChatFind: (q: string) => ['agent-chat-find', q] as const,
  /** 대화 작업 폴더의 시안 파일 (11/19). agent-chats 아래라 대화 알림 때 함께 다시 받는다 */
  agentMockups: (dir: string) => ['agent-chats', 'mockups', dir] as const,
  agentWork: ['agent-work'] as const,
  /** 에이전트와 정하거나 조율하는 중인 공부 주제 (명세 181 PR 2) */
  studyTalks: ['study-talks'] as const,
  /** 답을 기다리는 정본 후보 카드 (명세 156): 대화가 카드를 열고 닫을 때와 노트가 바뀔 때 다시 받는다 */
  canonCards: (rid: string) => ['canon-cards', rid] as const,
  /** 터미널 세션(터미널에서 띄운 Claude Code · Codex)의 상태 (훅, 10/30) */
  agentHooks: ['agent-hooks'] as const,
  agentMcp: ['mcp-servers'] as const,
  agentEnvironments: ['agent-environments'] as const,
  /** 설정 › 에이전트 › 환경의 폴더 (EnvFolders.tsx) */
  envFolders: ['env-folders'] as const,
  /** 고를 수 있는 모델 (맥의 Claude Code에게 묻는다. 대화 알림으로 다시 받지 않게 agent-chats 밖에 둔다) */
  agentModels: (agent = 'claude-code', here = false) => ['agent-models', agent, ...(here ? ['here'] : [])] as const,
  /** 대화를 맡길 수 있는 에이전트 (Claude · Codex · Gemini, 10/30) */
  agentKinds: ['agent-kinds'] as const,
  /** 서버를 쓰는 맥에서 이 컴퓨터의 것. agentKinds를 다시 읽으면 함께 다시 읽는다 (앞부분이 같다) */
  agentKindsHere: ['agent-kinds', 'here'] as const,
  /** 설정 › 에이전트 (에이전트마다 시작 권한 · 하는 일, 저절로 검토) */
  agentSettings: ['agent-settings'] as const,
  claudeAccounts: ['claude-accounts'] as const,
  codexAccounts: ['codex-accounts'] as const,
  /** 이어서 할 계정 (NextAccounts.tsx) */
  nextAccounts: ['next-accounts'] as const,
  centralMemo: ['agent-central-memo'] as const,
  account: ['account'] as const,
  devices: ['devices'] as const,
  /** 설정 › 고급 › 「여러 기기로 쓰기」 (12/2, multiDevice.ts) */
  multiDevice: ['multi-device'] as const,
  /** 연결된 폰과 등록한 지문 (PhoneLinks.tsx) */
  phoneLinks: ['phone-links'] as const,
  phoneServer: ['phone-server'] as const,
  agentExtras: (rid: string, agent: string, here = false) => ['agent-extras', rid, agent, ...(here ? ['here'] : [])] as const,
  /** 앱 피드백 (설정 폴더의 개인 저장소 사본. 프로젝트 알림과 상관없다) */
  feedback: ['feedback'] as const,
  /** 소개 절 확인 기록 (about.yaml, 11/11 안 C′): 피드백 알림에 같이 다시 받는다 */
  aboutChecks: ['feedback', 'about'] as const,
  /** 규칙 · 실험 목록과 사용자 답 (소개 › 실험, rules.yaml): 피드백 알림에 같이 다시 받는다 */
  rules: ['feedback', 'rules'] as const,
  /** 앱 문서 (명세 133, 서버 appDocs.ts) */
  appDocs: ['app-docs'] as const,
  appDocsStatus: ['app-docs', 'status'] as const,
  /** 앱 이력 (12/27, 서버 appHistory.ts) */
  appHistory: ['app-history'] as const,
  appHistoryOne: (id: string) => ['app-history', id] as const,
  appActivity: (kind?: string) => ['app-history', 'activity', kind ?? ''] as const,
  entrust: ['entrust'] as const,
  appDocsSearch: (q: string) => ['app-docs', 'search', q] as const,
  appDocsTree: ['app-docs', 'tree'] as const,
  appDocBundle: (path: string) => ['app-docs', 'bundle', path] as const,
  appDocReach: (path: string) => ['app-docs', 'reach', path] as const,
  appDocPr: (number: number) => ['app-doc-pr', number] as const,
  /** 명세를 맡은 에이전트 (명세 133, 서버 agentTake.ts) */
  specClaims: ['spec-claims'] as const,
  appDocFile: (path: string, from?: string) => ['app-docs', 'file', path, from ?? ''] as const,
  /** 이름 사전 (docs/names.yaml, 소개 › 참조 › 이름 사전) */
  names: ['names'] as const,
  /** 피드백 전부: 피드백 화면 · 레일의 수 · 맥 알림 · 폰 내 차례가 요청 하나를 나눠 쓴다 */
  feedbackAll: ['feedback', 'all'] as const,
  /** 피드백이 기다리는 PR (명세 145): GitHub을 읽으므로 피드백 알림마다 다시 받지 않는다 */
  feedbackWait: (key: string) => ['feedback-wait', key] as const,
  /** 피드백과 대화의 연결 (명세 155). of = 피드백 키나 대화 id: 피드백 알림에 같이 다시 받는다 */
  feedbackLinks: (by: 'key' | 'chat', of: string) => ['feedback', 'links', by, of] as const,
  /** 개인 저장소 줄 (저장소 화면): 피드백 알림에 같이 다시 받는다 */
  personalRepo: ['feedback', 'personal'] as const,
  /** 프로젝트마다 확인할 것의 수(판단할 맡긴 일 · 에이전트 고침 · 물은 기록): 레일 · 홈 · 폰 내 차례 */
  researchIssues: ['research-issues'] as const,
  /** 설정 › 기능: 이 컴퓨터의 플러그인 설치 상태 (plugins/index.tsx) */
  plugins: ['plugins'] as const,
  /** 서버로 정한 컴퓨터의 것 (설정 제안 카드, 명세 139) */
  pluginsAtServer: ['plugins', 'server'] as const,
  /** 설정 제안 카드가 읽는 그 밖의 설정 (AgentSettingCard.tsx). at = 어느 컴퓨터의 것인지 적은 주소의 꼬리 */
  settingSource: (source: string, at: string) => ['setting-source', source, at] as const,
  /** 앱이 쌓은 것의 크기 (설정 › 저장 공간) */
  storage: ['storage'] as const,
  /** 마지막 백업의 결과 (설정 › 저장 공간의 「GitHub에 백업한 것」) */
  backup: ['backup'] as const,
  /** 시작하기의 진행 (Tutorial.tsx · tutorialGuide.tsx) */
  tutorial: ['tutorial'] as const,
  /** 답을 기다리는 에이전트 기록 (알림 종). researchIssues 아래 키라 그 키를 다시 받을 때 함께 받는다 */
  recordTurns: ['research-issues', 'record-turns'] as const,
  /** 연구 공통 규칙 (설정 › 에이전트 › 공통 규칙, 개인 저장소 사본. 프로젝트 알림과 상관없다) */
  commonRules: ['common-rules'] as const,
  myGuides: ['my-guides'] as const,
  /** 네트워킹 (사람 목록 · 등록 추천 · 사람 페이지). 사람 목록을 저장하면 이 키 전체를 다시 받는다 (network/people.tsx announce) */
  network: ['network'] as const,
  people: ['network', 'people'] as const,
  peopleSuggestions: ['network', 'suggestions'] as const,
  /** 사람 페이지 (참고 문헌의 논문 · 함께 쓴 사람 · 나오는 곳) */
  person: (id: string) => ['network', 'person', id] as const,
  /** 사람 페이지의 새 논문: 네트워킹 키 밖에 두어 사람 목록을 저장해도 다시 찾지 않는다. 이름 · S2 저자가 바뀌면 새 키 */
  personNewPapers: (id: string, s2: string, name: string) => ['person-new-papers', id, s2, name] as const,
  /** 원고 저자와 서식 (/api/latex-setup). 네트워킹의 노트 저자 · 사람 고치기 창이 읽는다 */
  latexSetup: ['latex-setup'] as const,
  /** 구글 연결 상태 (네트워킹의 "나"를 이메일로 찾는다) */
  googleStatus: ['google-status'] as const,
  /** 홈 한 일 달력의 날짜별 모아 보기 (12/1): 한 주 · 보이는 프로젝트마다. 일지 · 기록 · 피드백 알림에 다시 받는다 */
  days: ['days'] as const,
  daysOf: (from: string, to: string, rids: string[]) => ['days', from, to, rids.join(',')] as const,
  /** 홈 달력 아래의 메모 (피드백 폴더 안이라 피드백 알림에 같이 다시 받는다: ['feedback', …]) */
  memos: ['feedback', 'memos'] as const,
  /** 시작 준비 (계정, 홈 카드) */
  setup: ['setup'] as const,
  outsideLog: ['outside-log'] as const,
  /** TeX와 쓰는 곳마다의 누락 (설정 › LaTeX 「TeX」 절 · 서식을 쓸 때 묻는 줄 · 계정 › TeX 줄, 명세 84) */
  tex: ['tex'] as const,
  /** 설치된 꾸러미 목록 (설정 › LaTeX 「TeX」 절 · 계정 › TeX 줄). ['tex']를 다시 받으면 같이 받는다 */
  texPackages: ['tex', 'packages'] as const,
  /** 설정 › 에이전트 › AI 키 (AgentSettings.tsx) */
  aiKey: ['settings', 'ai-key'] as const,
  appPassword: ['app-password'] as const,
  savedLogins: ['app-password', 'saved'] as const,
  codex: ['settings', 'codex'] as const,
  /** GitHub 로그인으로 읽은 저장소 목록 (계정, 홈의 시작 준비, 프로젝트 등록) */
  githubRepos: ['github-repos'] as const,
  projectKinds: ['project-kinds'] as const,
  removedProjects: ['removed-projects'] as const,
}

/** 공부 주제가 가진 작업물(study/<주제>/outputs/)이 바뀌면 그 주제의 작업물만 (목차는 studyData.ts가 다시 읽는다) */
const studyFiles = (file: string | undefined): QueryKey[] => { const topic = /^study\/([^/]+)\/outputs\//.exec(file ?? '')?.[1]; return topic ? [qk.outputs(studyPlaceOf(topic))] : [] }

/**
 * 알림 하나가 바꾸는 자료 (키 앞부분: 그 키로 시작하는 자료를 모두 다시 받는다).
 * 서버 쪽의 같은 표는 app.ts broadcast의 캐시 비우기(B 묶음)다.
 */
export function invalidationKeys(e: WorkbenchEvent): QueryKey[] {
  // 라이브러리의 개념노트를 에이전트가 고치면 라이브러리 고침 검토도 바뀐다
  // 개념노트 기록(records)은 라이브러리 기록 모음만 다시 받는다 (10/18)
  if (e.type === 'library') return e.part === 'papers' ? [qk.library, qk.papers] : e.part === 'concepts' ? [qk.library, qk.noteLeansAll, qk.agentEdits('library'), qk.blocks(LIBRARY_RID), qk.verification(LIBRARY_RID), qk.verificationAll] : e.part === 'records' ? [qk.records(LIBRARY_RID)] : e.part === 'figures' ? [qk.library, qk.figureOutputs] : e.part === 'study' ? studyFiles(e.file) : [qk.library]
  // 에이전트 대화는 파일이 아니라 현황과 상관없다
  // 앱 고치기 대화가 맡은 피드백의 처리 기록을 적으면 피드백 화면도 바뀐다
  // 그 대화 하나와 목록만 다시 받는다 (열린 대화를 모두 다시 받지 않게)
  // 쓰는 중인 글은 열린 대화에 바로 붙인다 (App.tsx). 다시 받을 것이 없다
  if (e.type === 'agent-draft') return []
  if (e.type === 'agent-hooks') return [qk.agentHooks]
  // 개인 저장소에서 새 처리 기록을 받으면 피드백 화면 · 레일의 수 (11/4: 앱을 다시 시작해야 보였다)
  if (e.type === 'feedback') return [qk.feedback, qk.days]
  if (e.type === 'account') return [qk.account, qk.setup, qk.githubRepos]
  // 계정 목록의 한도를 뒤에서 채움 (11/30): 설정 › 에이전트 › 에이전트 계정과 기기관리 · 대화 기본 설정이 다시 받는다
  if (e.type === 'agent-accounts') return [qk.claudeAccounts, qk.codexAccounts, qk.nextAccounts]
  // 앱 업데이트 상태는 AppUpdate.tsx가 따로 다시 확인한다 (App.tsx)
  if (e.type === 'app') return []
  // 플러그인을 설치 · 제거하면 그 기능의 자리(사이드바 줄 · 내 차례 · 홈의 수)가 바뀐다. App.tsx가 invalidatePluginChange로 따로 다시 받는다
  if (e.type === 'plugins') return []
  // 앱 고치기 대화의 피드백 화면은 slowInvalidationKeys가 (자주 오므로 느리게)
  if (e.type === 'agent-chat') return [qk.agentChatLists, ...(e.id ? [qk.agentChat(e.id)] : [qk.agentChats]), qk.agentWork, ...(e.research === APP_RID ? [] : [qk.studyTalks]), ...(e.research.startsWith('_') ? [] : [qk.canonCards(e.research)])]
  const keys = projectKeys(e)
  // research는 프로젝트 키 전체라 현황도 들어 있다
  return e.type === 'research' ? keys : [...keys, qk.status(e.research), qk.changes(e.research)]
}

/**
 * 느리게 다시 받는 자료: 도는 앱 고치기 대화는 1분에 여러 번 알리는데, 그때마다 피드백 전체(수백 KB)와 소개 확인을
 * 다시 받으면 브라우저의 연결(호스트당 6개)이 막혀 대화 열기가 그 뒤에 줄을 선다. App.tsx가 길게(15초) 모아 다시 받는다
 */
export function slowInvalidationKeys(e: WorkbenchEvent): QueryKey[] {
  return e.type === 'agent-chat' && e.research === APP_RID ? [qk.feedback] : []
}

/** 모든 사람 페이지 (qk.person(id)의 앞부분) */
const PERSON_PAGES: QueryKey = [...qk.network, 'person']

function projectKeys(e: Exclude<WorkbenchEvent, { type: 'library' | 'agent-chat' | 'agent-draft' | 'agent-hooks' | 'feedback' | 'account' | 'agent-accounts' | 'app' | 'plugins' }>): QueryKey[] {
  const rid = e.research
  // 확인할 것의 수(researchIssues)는 맡긴 일 · 노트(에이전트 고침) · 기록과, 고침을 받거나 되돌릴 때의 research 알림에서 바뀐다
  switch (e.type) {
    // research.yaml(제목 · 주제 · 원고 선언 …)이 바뀌면 그 프로젝트의 모든 자료와 프로젝트 목록
    case 'research': return [qk.project(rid), qk.noteLeans(rid), qk.canonCards(rid), qk.verificationAll, qk.researches, qk.agentEdits(rid), qk.researchIssues, qk.outputsInbox]
    // 노트 파일: 노트 목록 · 주제 카드 수 · 원고(노트도 원고일 수 있다) · 라이브러리의 "쓰는 곳" · 고침 검토
    case 'note': return [qk.notes(rid), qk.noteLeansAll, qk.canonCards(rid), qk.blocks(rid), qk.verification(rid), qk.verification(LIBRARY_RID), qk.verificationAll, qk.topics(rid), qk.manuscripts(rid), qk.library, qk.agentEdits(rid), qk.records(rid), qk.repoFiles(rid), qk.researchIssues, qk.outputs(rid), qk.outputsInbox, qk.claimLinks(rid)]
    case 'statement': return [qk.summary(rid)]
    // 기록: 요약의 할 일과 기록 모음, 안 올린 기록 (일지도 올리는 기록이다)
    // 사람 페이지의 "나오는 곳"이 기록에서 이름을 찾는다
    case 'comments': return [qk.summary(rid), qk.records(rid), qk.recordsUnpublished(rid), PERSON_PAGES, qk.researchIssues, qk.days]
    case 'journal': return [['project', rid, 'journal'], qk.recordsUnpublished(rid), qk.days]
    // research.yaml sources의 파일(원고 · 그림 · 참고 자료 · 작업 목록 · 검토 문서)
    // 프로젝트 bib는 네트워킹의 등록 추천과 사람 페이지(참고 문헌의 논문 · 나오는 곳)가 읽는다
    // 검토 문서가 바뀌면 레일 · 홈의 수(검토할 문서, 12/12)도 다시 센다
    case 'sources': return [qk.manuscripts(rid), qk.materials(rid), qk.info(rid), qk.repoFiles(rid), qk.peopleSuggestions, PERSON_PAGES, qk.researchIssues]
    case 'tasks': return [qk.tasks(rid), qk.outputs(rid), qk.outputsInbox, qk.verification(rid), qk.verificationAll, qk.researchIssues, qk.claimLinks(rid)]
    case 'problems': return [qk.problems(rid), qk.researchIssues, qk.outputs(rid), qk.outputsInbox]
    // 작업물 폴더: 건넨 판 · 폴더에서 고친 것 (쓰임은 노트 · 시도에서 계산하므로 그쪽 알림에도 다시 받는다)
    case 'outputs': return [qk.outputs(rid), qk.outputsInbox, qk.figureOutputs]
    case 'records-publish': return [qk.recordsPublish(rid)]
    case 'preamble': return []
  }
}

/**
 * 알림은 몰려서 온다(저장 한 번, 에이전트가 파일 여러 개를 한꺼번에 바꿀 때). 첫 알림은 바로 다시 받고,
 * 그 뒤 잠깐(0.4초) 동안 온 키는 모았다가 한 번에(겹침 없이) 다시 받는다.
 * 받는 중인 자료는 겹쳐 요청하지 않는다. 받는 중인 답에는 이 알림의 변경이 없을 수 있으므로, 끝난 뒤 한 번 더 받는다.
 * (겹쳐 받으면 느린 목록의 요청이 쌓이고 다른 자료까지 그 뒤에 줄을 서, 화면이 1분 넘게 옛 내용에 머문다)
 */
export function batchInvalidation(client: QueryClient, wait = 400) {
  let pending: QueryKey[] = []
  /** 알림이 왔을 때 이미 받고 있던 자료 (자료 하나씩, 끝나면 다시 받는다). 그새 떠난 화면의 것도 세어, 끝난 뒤 낡았다고 적어 돌아올 때 다시 받는다 */
  let held = new Map<string, QueryKey>()
  let timer: ReturnType<typeof setTimeout> | undefined
  const run = (keys: QueryKey[]) => {
    const filters = [...new Map(keys.map((k) => [JSON.stringify(k), { queryKey: k, exact: false }])).values(), ...[...held.values()].map((k) => ({ queryKey: k, exact: true }))]
    // 이번에 새로 시작하는 요청을 받는 중으로 세지 않게, 다시 받기 전에 먼저 모두 살핀다
    held = new Map(filters.flatMap((f) => client.getQueryCache().findAll({ ...f, fetchStatus: 'fetching' })).map((q) => [q.queryHash, q.queryKey]))
    for (const f of filters) void client.invalidateQueries(f, { cancelRefetch: false })
  }
  const close = () => {
    const keys = pending
    pending = []
    if (keys.length || held.size) { run(keys); timer = setTimeout(close, wait) } else timer = undefined
  }
  return {
    add(keys: QueryKey[]) {
      if (!keys.length) return
      if (timer === undefined) { run(keys); timer = setTimeout(close, wait) } else pending.push(...keys)
    },
    cancel() { clearTimeout(timer); timer = undefined; pending = []; held.clear() },
  }
}

/**
 * Notices that are not a change of files the watcher reports: a conversation changed, a terminal session's state, new feedback records, the GitHub login.
 * A changed figure or note file sends its own notice, so these do not ask for the figure list again (App.tsx).
 */
const NOT_FILE_NOTICES: ReadonlySet<WorkbenchEvent['type']> = new Set(['agent-chat', 'agent-hooks', 'feedback', 'account'])
export const fileNotice = (e: WorkbenchEvent): boolean => !NOT_FILE_NOTICES.has(e.type)

/** How often a conversation notice may refresh the screens that read by version (App.tsx) */
export const CHAT_BUMP_MS = 10_000

/**
 * Runs `run` at most once per `every` ms, and always once after the last call (the first call runs after `wait`).
 * A working conversation sends a notice per item. Those notices are not file changes, but they are the only quick sign that the agent committed
 * (changes inside .git send no file notice), so the screens that read by version still refresh, only rarely.
 */
export function rareCall(run: () => void, every = CHAT_BUMP_MS, wait = 400) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let last = -Infinity
  const call = () => {
    if (timer !== undefined) return
    timer = setTimeout(() => { timer = undefined; last = Date.now(); run() }, Math.max(wait, last + every - Date.now()))
  }
  return Object.assign(call, { cancel() { clearTimeout(timer); timer = undefined } })
}
