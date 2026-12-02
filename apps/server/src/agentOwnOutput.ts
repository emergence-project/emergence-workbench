/**
 * 대화 자신의 도구 출력 (12/2 피드백 「허락 카드」 ②, Q4). Claude Code는 긴 도구 출력을 계정 폴더의
 * projects/<작업 폴더 이름>/<세션>/tool-results/ 에 파일로 두고 에이전트에게 그 파일을 읽으라고 한다.
 * 더한 계정의 폴더(앱 설정 폴더의 claude-accounts/<id>)는 통째로 비밀로 보므로(chat-readonly.ts APP_SECRET), 제 출력을 읽어도 「돈 · 계정」 카드가 떴다.
 * 그래서 비밀 판정에서만, 이 대화의 지금 세션의 tool-results 를 뺀다. 가장 좁게:
 * - 경로는 글자 그대로 적은 절대 경로이고(.. · 무늬 · 변수 · 따옴표 안 치환 없음), 실제 자리(링크를 따라간 곳)도 그 폴더 안일 때만
 * - 셸 명령은 단순 명령 하나(grep · head · sed -n · cat · ls …)만: 펼치기 · 잇기 · 넘기기($ · 백틱 · 괄호 · | ; & · < >)가 든 줄은 빼지 않는다
 * - 줄에 .. 마디나 점으로 시작하는 무늬(.*, 옛 bash 에서 .. 에 맞음)가 있거나, 그 폴더로 옮겨 가는(cd · pushd · -C) 줄은 빼지 않는다
 * 다른 대화 · 다른 세션의 기록, 로그인 파일(.credentials.json), 계정 폴더의 다른 파일은 그대로 비밀이다. 읽기 토글 · 폴더 밖 쓰기 같은 다른 판정은 바꾸지 않는다.
 * OS 격리가 걸린 대화는 격리가 로그인 파일 · 다른 대화의 기록 읽기를 막는다 (agentSandbox.ts). 이 모듈은 판정(고위험 영역)이다
 */
import path from 'node:path'
import { realPlace } from './agentPlaces.js'

/** 이 대화의 Claude Code 계정 폴더와 지금 세션 (Claude 대화만, 세션을 안 뒤) */
export interface OwnLog { configDir: string; session: string }

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
/** 셸이 펼치거나 낱말을 끊는 글자: 이것이 든 경로는 글자 그대로가 아니다 */
const PLAIN = String.raw`[^\s'"\x60$*?[\]{}\\;|&<>()!~#]`
/** 세션 폴더 이름 꼴 (Claude Code의 세션 id: uuid) */
const SESSION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** 그 세션의 tool-results 와 그 아래 (작업 폴더 이름 마디는 하나, . · .. 아님) */
function rootRe(dir: string, session: string): RegExp {
  return new RegExp(`^${esc(dir)}/projects/(?!\\.\\.?/)${PLAIN}+/${esc(session)}/tool-results(?:/|$)`)
}

/** 절대 경로가 이 대화의 지금 세션의 tool-results 안인지: 글자로 푼 자리와 실제 자리 둘 다 */
export function isOwnOutput(abs: string, own: OwnLog | undefined): boolean {
  if (!own || !SESSION.test(own.session) || !path.isAbsolute(abs)) return false
  if (abs.split('/').some((x) => x === '..' || x === '.')) return false
  const dir = path.resolve(own.configDir)
  if (!rootRe(dir, own.session).test(path.resolve(abs))) return false
  const realDir = realPlace(dir), real = realPlace(abs)
  return !!realDir && !!real && rootRe(realDir, own.session).test(real)
}

/** 줄 전체가 빼도 되는 꼴인가: .. 마디 · 점으로 시작하는 무늬가 없다 */
const PARENT = /(?:^|[\s/'"=])\.\.(?=$|[\s/'"])/
const DOT_GLOB = /(?:^|[\s/'"=])\.[^\s/'"]*[*?[]/
/**
 * 단순 명령 하나가 아닌 줄: 펼치기($ · 백틱 · 괄호), 잇기(| ; & 줄바꿈), 넘기기(< >). 경로 글자를 바꿔 다른 파일을 만들 수 있어
 * (`$(dirname …)/다른 대화.jsonl`, `echo … | sed … | xargs cat`, python 안의 dirname, 12/2 자체 점검) 빼지 않는다
 */
const COMPUTES = /[$`()|;&<>\n]/
/** 폴더를 옮기는 자리 (그 뒤 상대 경로가 그 폴더에서 풀린다) */
const MOVES_INTO = /(?:\b(?:cd|pushd)|\s-C|--(?:directory|cwd|work-tree|git-dir))[\s=]+["']?$/

/**
 * 명령 글에서 이 대화의 도구 출력 경로를 뺀 글 (비밀 판정에만 쓴다). 빼지 못하면 글 그대로.
 * 경로는 낱말 처음(줄 처음 · 빈칸 · 따옴표 · =)에서 시작해 낱말 끝에서 끝나야 한다
 */
export function withoutOwnOutputs(text: string, own: OwnLog | undefined): string {
  if (!own || !SESSION.test(own.session) || !text.includes(own.session)) return text
  if (PARENT.test(text) || DOT_GLOB.test(text) || COMPUTES.test(text)) return text
  const re = new RegExp(`(?<=^|[\\s'"=])${esc(path.resolve(own.configDir))}/projects/${PLAIN}+/${esc(own.session)}/tool-results(?:/${PLAIN}*)*(?=$|[\\s'";|&)<>])`, 'g')
  return text.replace(re, (m, at: number) => (MOVES_INTO.test(text.slice(0, at)) || !isOwnOutput(m, own) ? m : 'OWN_TOOL_OUTPUT'))
}

/** 판정(agentPolicy.ts PolicyCtx.own)이 쓰는 꼴: own 은 부를 때마다 읽는다 (세션 id 는 첫 응답 뒤에 안다) */
export interface OwnOutputs { path: (at: string, pattern: string) => boolean; strip: (text: string) => string }
export function ownOutputs(own: () => OwnLog | undefined): OwnOutputs {
  return {
    // 읽는 도구: 그 자리가 제 출력 안이고, Glob 무늬가 있으면 그 폴더를 벗어나지 않을 때(상대 경로, .. 없음)만
    path: (at, pattern) => isOwnOutput(at, own()) && (!pattern || (!path.isAbsolute(pattern) && !pattern.split('/').includes('..'))),
    strip: (text) => withoutOwnOutputs(text, own()),
  }
}
