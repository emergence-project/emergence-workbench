/**
 * 대화 자신의 도구 출력 (12/2 피드백 「허락 카드」 ②, Q4). Claude Code는 긴 도구 출력을 계정 폴더의
 * projects/<작업 폴더 이름>/<세션>/tool-results/ 에 파일로 두고 에이전트에게 그 파일을 읽으라고 한다.
 * 더한 계정의 폴더(앱 설정 폴더의 claude-accounts/<id>)는 통째로 비밀로 보므로(chat-readonly.ts APP_SECRET), 제 출력을 읽어도 「돈 · 계정」 카드가 떴다.
 * 맥락을 요약한 뒤에는 이 대화의 기록(projects/<작업 폴더 이름>/<세션>.jsonl)을 읽으라고도 한다 (12/26 피드백).
 * 그래서 읽기 도구(Read · Grep · Glob)가 이 대화의 지금 세션의 폴더와 기록 파일을 읽을 때만 비밀로 보지 않는다. 막혔다는 알림(agentWallNotice.ts)도 이 함수로 뺀다. 가장 좁게:
 * - 경로는 글자 그대로 적은 절대 경로이고(.. · . 마디 없음), 실제 자리(링크를 따라간 곳)도 그 폴더 안이거나 그 기록 파일일 때만
 * - Glob 무늬는 글자 · 숫자 · _ - . * ? / 와 빈칸만, .. 없이 (중괄호 · 대괄호 · 역슬래시 · 절대 무늬는 빼지 않는다)
 * 셸 명령은 빼지 않는다 (12/2 Opus 검토: 글자 예외는 따옴표 쪼개기 · 역슬래시 · 중괄호로 우회됐다). 셸로 읽으려면 격리가 걸린 대화여야 하고,
 * 격리는 이 대화의 세션 폴더만 열고 계정 폴더의 나머지를 OS 수준에서 막는다 (agentSandbox.ts). 이 모듈은 판정(고위험 영역)이다
 */
import path from 'node:path'
import { realPlace } from './agentPlaces.js'

/** 이 대화의 Claude Code 계정 폴더와 지금 세션 (Claude 대화만, 세션을 안 뒤) */
export interface OwnLog { configDir: string; session: string }

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
/** 작업 폴더 이름 마디에 쓰는 글자 (Claude Code는 영숫자 밖을 - 로 바꾼다) */
const SLUG = '[A-Za-z0-9_-]+'
/** 세션 폴더 이름 꼴 (Claude Code의 세션 id: uuid) */
const SESSION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** 빼도 되는 Glob 무늬의 글자 */
const PLAIN_GLOB = /^[A-Za-z0-9_\-.*?/ ]*$/

/** 그 세션의 폴더(tool-results · 하위 에이전트의 기록)와 그 아래, 그 세션의 기록 파일 */
function rootRe(dir: string, session: string): RegExp {
  return new RegExp(`^${esc(dir)}/projects/${SLUG}/${esc(session)}(?:/|\\.jsonl$|$)`)
}

/** 절대 경로가 이 대화의 지금 세션의 폴더 안이거나 그 기록 파일인지: 글자 그대로 · 푼 자리 · 실제 자리 셋 다 */
export function isOwnOutput(abs: string, own: OwnLog | undefined): boolean {
  if (!own || !SESSION.test(own.session) || !path.isAbsolute(abs) || abs.includes('..')) return false
  if (abs.split('/').some((x) => x === '.')) return false
  const dir = path.resolve(own.configDir), re = rootRe(dir, own.session)
  if (!re.test(abs) || !re.test(path.resolve(abs))) return false
  const realDir = realPlace(dir), real = realPlace(abs)
  return !!realDir && !!real && rootRe(realDir, own.session).test(real)
}

/** 판정(agentPolicy.ts PolicyCtx.own)이 쓰는 꼴: own 은 부를 때마다 읽는다 (세션 id 는 첫 응답 뒤에 안다) */
export interface OwnOutputs { path: (at: string, pattern: string) => boolean }
export function ownOutputs(own: () => OwnLog | undefined): OwnOutputs {
  return {
    // 읽는 도구: 그 자리가 제 출력 안이고, Glob 무늬가 있으면 그 폴더를 벗어나지 못하는 꼴(상대, .. · 중괄호 · 대괄호 · 역슬래시 없음)일 때만
    path: (at, pattern) => isOwnOutput(at, own()) && (!pattern || (PLAIN_GLOB.test(pattern) && !pattern.startsWith('/') && !pattern.includes('..'))),
  }
}
