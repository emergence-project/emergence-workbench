/**
 * 권한 단계와 「늘 묻는 것」 (12/1 사용자 결정 「권한 설정을 복잡하게 커스텀하지 말고 기존 에이전트 앱의 방식을 따라 단계 하나를 고르게」).
 * 설정 › 에이전트 › 권한과 자동화 범위의 표 둘이 이 자료를 읽는다. 판정(apps/server/src/agentPolicy.ts)은 이 자료를 읽지 않고,
 * 이 자료가 판정을 따른다: 판정과 어긋나면 이 자료를 고친다 (agentTrustSteps.test.ts가 단계 표를 판정과 견준다).
 * 에이전트에게 미리 알리는 안내문(agentPrompts.ts briefFor)도 alwaysAskBrief로 같은 목록을 붙인다 (막힐 시도로 토큰을 쓰지 않게).
 */
import { presetAuto } from './chat-auto.js'
import type { NeverBypass } from './chat-bypass.js'
import { permOf, type AgentTrust } from './agent-settings.js'

/** 단계 표의 한 칸: 묻지 않음 · 물음 · 막음 · 계획 승인 뒤 */
export type StepCell = 'auto' | 'ask' | 'blocked' | 'plan'
/** 단계 하나가 하는 일마다 묻는지. files = 파일 읽기 도구, anywhere = 등록한 폴더 밖도 묻지 않고 읽음(자동) */
export interface TrustSteps { files: 'auto'; anywhere: boolean; readCmd: StepCell; edit: StepCell; run: StepCell; web: StepCell }

/**
 * 권한 이름 하나의 표 줄: 판정이 쓰는 값(presetAuto = 읽기 · 실행 · 웹 보기의 처음 값, 모드 = 고치기)에서 그린다.
 * 대화에서 「늘 허락」으로 켠 것 · 설정에서 직접 정한 자동 허용은 여기에 없다 (그 대화의 「이 대화의 권한」에서 봄)
 */
export function trustSteps(trust: AgentTrust): TrustSteps {
  const { write, mode } = permOf(trust)
  const a = presetAuto(write, mode)
  const cell = (on: boolean): StepCell => (on ? 'auto' : 'ask')
  return {
    files: 'auto',
    anywhere: write !== 'read' && mode === 'auto',
    readCmd: cell(a.read),
    edit: write === 'read' ? 'blocked' : mode === 'ask' ? 'ask' : mode === 'plan' ? 'plan' : 'auto',
    run: cell(a.run),
    web: cell(a.web),
  }
}

/**
 * 「늘 묻는 것」 한 줄. kind: ask = 가장 넓은 단계(자동)에서도 한 번씩 묻는 것 · never = 허락해도 하지 않는 것.
 * 「격리가 막는 것」(OS 격리, 12/2 #934)은 never에 where: 'sandbox'로 둔다 (격리 안에서 도는 대화: 프로젝트 · 기록, 하위는 맡은 일을 따름).
 * group = 화면에서 한 줄로 묶는 차례 (같은 수끼리 한 줄). where = 그 대화 종류에서만 (없으면 모든 대화)
 */
export type AlwaysAskKind = 'ask' | 'never'
export interface AlwaysAskRow {
  id: string
  kind: AlwaysAskKind
  group: number
  where?: 'central' | 'app' | 'sandbox'
  ko: string
  en: string
  /** 예 (짧게) */
  exKo: string
  exEn: string
}

/** 판정(agentPolicy.ts autoCore · readFully)에서 고른 것: 자동 단계에서도 한 번씩 묻는다 */
const ASK: AlwaysAskRow[] = [
  { id: 'delete', kind: 'ask', group: 1, ko: '되살릴 수 없는 지우기', en: 'Deleting what git cannot restore', exKo: '커밋하지 않은 파일 지우기 · 고친 것 버리기', exEn: 'deleting uncommitted files, discarding changes, any rm line that is not plain absolute paths' },
  { id: 'outside', kind: 'ask', group: 1, ko: '밖으로 보내기', en: 'Sending outside', exKo: '푸시 · 설치 · 내려받기', exEn: 'push, installs, downloads' },
  { id: 'merge', kind: 'ask', group: 1, ko: '합치기', en: 'Merging', exKo: 'PR 합치기', exEn: 'merging a pull request' },
  { id: 'restart', kind: 'ask', group: 2, ko: '앱 다시 시작', en: 'Restarting the app', exKo: '서비스 다시 시작', exEn: 'restarting the service' },
  { id: 'money', kind: 'ask', group: 2, ko: '돈 · 계정', en: 'Money and accounts', exKo: '로그인 · 열쇠 고리', exEn: 'sign-in, keychain' },
  { id: 'secret', kind: 'ask', group: 3, ko: '비밀이 든 곳', en: 'Places with secrets', exKo: '열쇠 · 로그인 파일', exEn: 'keys, sign-in files' },
  { id: 'outside-folder', kind: 'ask', group: 3, ko: '작업 폴더 밖', en: 'Outside the work folder', exKo: '폴더 밖을 고치거나 거기서 돌리기', exEn: 'changing or running outside the folder' },
  { id: 'git', kind: 'ask', group: 3, ko: 'git 내부', en: 'Git internals', exKo: '.git 아래 훅 · 설정', exEn: 'hooks and settings under .git' },
  { id: 'unread', kind: 'ask', group: 4, ko: '끝까지 읽지 못한 명령', en: 'Commands the app could not read through', exKo: '앱이 무엇을 하는지 가리지 못한 명령', exEn: 'commands the app could not work out' },
  // 격리 안 대화의 네트워크 물음 (agentPolicy.ts judgeNet LOCAL_HOST): 「웹 보기」와 상관없이 매번 묻고 「늘 허락」이 없다 (12/2)
  { id: 'local-network', kind: 'ask', group: 5, ko: '내부 네트워크 접속', en: 'Local network', exKo: '집 · 회사 망의 다른 기기(격리 안 대화)', exEn: 'other devices on your home or office network (sandboxed conversations)' },
]

/** 중앙 대화가 허락해도 하지 않는 것 (agentPolicy.ts judgeCentral의 NEVER와 도는 앱 폴더): 키가 판정의 NeverBypass와 짝이라 새 키가 생기면 형 검사가 잡는다 */
const CENTRAL_NEVER: Record<NeverBypass | 'app-tree', [string, string]> = {
  'force-push': ['강제 푸시', 'force push'],
  'reset-hard': ['reset --hard', 'reset --hard'],
  'delete-main': ['main 지우기', 'deleting main'],
  'rm-outside-temp': ['임시 폴더 밖 rm -rf', 'rm -rf outside temp folders'],
  'workbench-write': ['workbench/ 쓰기', 'writing under workbench/'],
  'app-tree': ['도는 앱 폴더 바꾸기', 'changing the running app\'s folder'],
}
/** 앱 고치기 대화가 직접 하지 않고 앱이 맡는 것 (agentPolicy.ts APP_OWNED) */
const APP_NEVER: [string, string, string, string] = ['직접 푸시 · PR · 앱 서비스', 'pushing, PRs and the app service by hand', '앱이 맡고, 「자동」(전에 고른 편집 자동 포함)이면 CI가 초록인 자기 PR을 묻지 않고 합침', 'the app does them; in Auto (and an earlier Auto edit) it merges its own pull request without asking once CI is green']

export const AGENT_ALWAYS_ASK: readonly AlwaysAskRow[] = [
  ...ASK,
  ...Object.entries(CENTRAL_NEVER).map(([id, [ko, en]]): AlwaysAskRow => ({ id, kind: 'never', group: 0, where: 'central', ko, en, exKo: '', exEn: '' })),
  { id: 'app-owned', kind: 'never', group: 0, where: 'app', ko: APP_NEVER[0], en: APP_NEVER[1], exKo: APP_NEVER[2], exEn: APP_NEVER[3] },
  // 격리 안 대화의 명령은 이 컴퓨터로 나가지 못한다: 묻지 않고 막고 허락할 수도 없다 (12/2 #934, agentSandbox.ts deniedDomains · ownComputerDenied)
  { id: 'own-computer', kind: 'never', group: 0, where: 'sandbox', ko: '이 컴퓨터 접속', en: 'Connecting to this computer', exKo: 'localhost · 이 앱 서버 · 이 컴퓨터의 주소, 어느 포트든', exEn: 'localhost, this app\'s server, this computer\'s addresses, on any port' },
]

/** 화면의 줄 묶음: 같은 group끼리 이름 · 예를 이어 한 줄로 */
export function alwaysAskGroups(lang: 'ko' | 'en'): { name: string; ex: string }[] {
  const asks = AGENT_ALWAYS_ASK.filter((r) => r.kind === 'ask')
  const groups = [...new Set(asks.map((r) => r.group))]
  return groups.map((g) => {
    const rows = asks.filter((r) => r.group === g)
    return { name: rows.map((r) => (lang === 'ko' ? r.ko : r.en)).join(' · '), ex: rows.map((r) => (lang === 'ko' ? r.exKo : r.exEn)).join(lang === 'ko' ? ' · ' : ', ') }
  })
}

/** 에이전트 안내문에 붙이는 한 줄 (영어). short = 이름만 (연구 대화의 글은 5,000자를 넘지 않는다, 명세 136 C2) */
export function alwaysAskBrief(short = false): string {
  const asks = AGENT_ALWAYS_ASK.filter((r) => r.kind === 'ask').map((r) => (short ? r.en.toLowerCase() : `${r.en.toLowerCase()} (${r.exEn})`))
  if (short) return `At every permission the app asks before: ${asks.join('; ')}. Do not look for a way around it.`
  return `Even at the widest permission (auto) the app asks the user before: ${asks.join('; ')}. Expect the question instead of trying another way around it.`
}
