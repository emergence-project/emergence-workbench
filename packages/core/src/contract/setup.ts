/**
 * 시작 준비 API의 계약 (계정 화면과 홈의 "시작 준비" 카드, 서버 routes/setup.ts · 화면 api/setup.ts).
 * 공개 저장소에서 앱을 받은 사람이 쓸 준비를 한 화면에서 마치게 한다 (10/20 15:35 피드백, 10/21 시안).
 * GitHub · 구글 연결은 각자의 API(github-repos · google/status)가 알려 준다.
 */
import { z } from 'zod'

/** 이 앱을 MCP로 부르는 바깥 에이전트 (POST /setup/agents/:key/register로 버튼 하나에 등록) */
export const McpAgentKey = z.enum(['claude-desktop', 'claude-code', 'codex', 'antigravity', 'grok'])
/** 접속을 받거나 막는 줄 (명세 195): 위의 에이전트와, 목록에 없는 이름으로 접속하는 「그 밖의 에이전트」 */
export const OutsideKey = z.enum([...McpAgentKey.options, 'other'])

export const SetupView = z.object({
  /** 커밋에 적힐 이름 · 이메일 (git config --global). 비어 있으면 앱이 연구 저장소에 올리지 못한다 */
  git: z.object({ name: z.string(), email: z.string() }).strict(),
  /** git 설정이 비어 있어 앱이 대신 적는 이름 · 이메일 (내려받은 앱, git.ts setFallbackIdentity). 있으면 커밋 이름은 할 일이 아니다 */
  gitAuto: z.object({ name: z.string(), email: z.string() }).strict().optional(),
  /** 커밋 이름이 비어 있을 때 이 컴퓨터가 로그인한 GitHub 계정의 이름 · noreply 이메일 (「GitHub 계정으로 채우기」, 11/19). 못 찾으면 없음 */
  gitFromGitHub: z.object({ name: z.string(), email: z.string() }).strict().optional(),
  /** 등록한 프로젝트 수 */
  projects: z.number(),
  /** 개인 저장소 주소 (없으면 null). active: 이번에 앱을 시작할 때 받아 둔 주소와 같으면 true (아니면 다시 시작해야 쓴다). restarting: 정한 직후 앱이 그것을 받으러 스스로 다시 시작하는 중 (11/19) */
  personal: z.object({ remote: z.string().nullable(), active: z.boolean(), restarting: z.boolean().optional() }).strict(),
  /**
   * 이 앱을 MCP로 부르는 에이전트마다 (Claude 앱 · Claude Code · Codex, 10/21 "에이전트 연결을 구분해서", 11/8 Claude 앱과 「연결」 버튼):
   * installed = 그 에이전트의 명령(claude · codex)이 이 컴퓨터에 깔려 있는지, registered = 그 에이전트 설정에 이 앱의 MCP 입구가 있는지, at = 마지막으로 앱을 부른 때(없으면 null), command = 등록 명령, blocked = 사용자가 접속을 막음 (명세 195).
   * 등록과 부름은 다르다: 등록하기 전에 열린 세션은 부르지 못한다
   */
  agents: z.array(z.object({ key: McpAgentKey, name: z.string(), installed: z.boolean(), registered: z.boolean(), at: z.string().nullable(), command: z.string(), blocked: z.boolean() }).strict()),
  /** 「그 밖의 에이전트」 한 줄 (명세 195): 막았는지와 마지막으로 부른 때 */
  otherAgents: z.object({ at: z.string().nullable(), blocked: z.boolean() }).strict(),
  /** 앱 밖 에이전트가 대화를 읽어도 되나 (명세 195 PR 2, 처음에는 꺼짐) */
  outsideChats: z.boolean(),
  /**
   * 이 컴퓨터에 설치 (10/21 "다른 컴퓨터에서도 아이콘부터 에이전트 등록까지 설치 과정에서"): scripts/install.sh가 하는 일 중 앱이 볼 수 있는 것.
   * app = ~/Applications의 앱 아이콘(Spotlight · Launchpad · 바탕화면), dock = Dock에 고정, service = 백그라운드 서비스 등록. command = 설치 명령 (빠진 것을 마저 한다)
   */
  /**
   * 공용 라이브러리 (10/21 맥미니: 받아 둔 research-library를 앱이 몰랐고 화면에서 정할 곳도 없었다).
   * path = 지금 정한 폴더, suggest = 정하지 않았을 때 다른 컴퓨터가 쓰는 라이브러리와 이름이 같은, 이 컴퓨터에 받아 둔 폴더,
   * create = 정하지 않았을 때 「라이브러리 만들기」(12/12)가 만들 자리(~로 줄임). 만들 수 없는 경로 · 예제 모드면 null
   */
  library: z.object({ path: z.string().nullable(), suggest: z.string().nullable(), create: z.string().nullable() }).strict(),
  /** scripts/install.sh가 한 일. 설치 파일로 깐 앱이면 null (설치 명령이 없다) */
  install: z.object({ app: z.boolean(), dock: z.boolean(), service: z.boolean(), command: z.string() }).strict().nullable(),
  /**
   * 다른 컴퓨터의 프로젝트 중 이 컴퓨터에 없는 것 (10/21 "새 컴퓨터에 원래 프로젝트가 나와야, 최소한 받을지 물어야"):
   * 개인 저장소의 _settings/<컴퓨터>/projects.yaml(백업이 올림)에서 읽는다. local = 같은 이름의 폴더가 받을 곳에 이미 있으면 그 경로(받지 않고 등록만)
   */
  elsewhere: z.array(z.object({
    machine: z.string(), title: z.string(), remote: z.string().nullable(), folder: z.string(), tags: z.array(z.string()),
    state: z.string().optional(), local: z.string().nullable(),
  }).strict()),
  /** 받을 곳 (이미 등록한 프로젝트들이 모인 폴더, 없으면 ~/GitHub) */
  cloneDir: z.string(),
  /** latexmk를 찾았는지 (PDF 컴파일) */
  tex: z.boolean(),
}).strict()

// ---------- 요청 ----------
/** POST /setup/personal/create: GitHub에 비공개 저장소를 만들어 개인 저장소로 정한다 (이름만) */
export const SetupPersonalCreateBody = z.object({ name: z.string() }).strict()
/** PUT /setup/library: 공용 라이브러리 폴더 (절대 경로) */
export const SetupLibraryBody = z.object({ path: z.string() }).strict()
/** PUT /setup/agents/:key/access: 그 에이전트의 접속을 받거나 막는다 (key = OutsideKey, 사용자만) */
export const OutsideAccessBody = z.object({ allowed: z.boolean() }).strict()
/** PUT /setup/outside-chats: 앱 밖 에이전트의 대화 읽기를 켜고 끈다 (사용자만) */
export const OutsideChatsBody = z.object({ on: z.boolean() }).strict()
export const SetupGitBody = z.object({ name: z.string(), email: z.string() }).strict()
export const SetupPersonalBody = z.object({ remote: z.string() }).strict()
/** 다른 컴퓨터의 프로젝트 하나를 받아(이미 있으면 그대로) 등록한다 */
export const SetupFetchBody = z.object({ remote: z.string(), folder: z.string(), tags: z.array(z.string()).optional() }).strict()

export type SetupView = z.infer<typeof SetupView>
export type SetupGitBody = z.input<typeof SetupGitBody>
export type SetupPersonalBody = z.input<typeof SetupPersonalBody>
export type SetupFetchBody = z.input<typeof SetupFetchBody>
export type SetupPersonalCreateBody = z.input<typeof SetupPersonalCreateBody>
export type SetupLibraryBody = z.input<typeof SetupLibraryBody>
export type McpAgentKey = z.infer<typeof McpAgentKey>
export type OutsideKey = z.infer<typeof OutsideKey>
export type OutsideChatsBody = z.input<typeof OutsideChatsBody>
export type OutsideAccessBody = z.input<typeof OutsideAccessBody>
