// 한 번 묻는 「외부」 카드가 크리티컬(사용자만 답함)인지와 그 까닭 (11/30 사용자 결정 「네트워크만 크리티컬」, agentKid criticalOf가 읽는다)
import os from 'node:os'
import path from 'node:path'
import { commandKind, heredocBodiesRemoved, touchesSecret } from '@rw/core'
import type { ASK_CRITICAL } from '@rw/core/contract/agentChatsItems'
import { globHitsGit, placer, realPlace } from './agentPlaces.js'
import type { PolicyCtx } from './agentPolicy.js'
import { commandCritical, CRITICAL } from './critical.js'

export type AskCritical = (typeof ASK_CRITICAL)[number]

/** git 폴더로 옮겨 가는 치환 (cd "$(git rev-parse --git-dir)" 등): 글자로만 보이는 git 내부 */
export const GIT_DIR_CD = /\b(cd|pushd)\s+["']?(\$\(|`)[^)`]*(--git-dir|--git-path|--git-common-dir|--absolute-git-dir|\.git\b)|\b(cd|pushd)\s+["']?\$\{?GIT_DIR\b/

/**
 * 묻는 판정은 그대로이고 누가 답하는지만 가른다. 사용자에게 가는 것이 기본이고, 아래를 모두 지나야 none(중앙이 답함)이다 (11/30 Fable 검토로 좁힌 차례):
 * 1. 크리티컬 목록의 낱말이 줄 어디에도(따옴표 · 감싼 글 안 포함) 없다 → 있으면 그 까닭
 * 2. 비밀이 든 곳을 건드리지 않는다 → money.  /dev/tcp · udp 꼴이 없다 → outside
 * 3. 경로를 모두 안으로 봐도 외부가 아니다(네트워크 · 시스템 프로그램 · git push · 값을 모르는 변수 · 깊은 감싸기) → outside. 지우기가 아니다 → delete
 * 4. git 내부(.git, 링크 · 무늬 포함, 실제 자리를 모르면 git으로 본다)를 건드리지 않는다 → git
 * 5. 읽기면 none. 읽기가 아니면 읽기 전용 대화가 아니고, 작업 폴더 밖으로 건드리는 곳이 모두 임시 폴더(/tmp · 시스템 임시 폴더)일 때만 none → 아니면 outside
 * 곧 중앙이 답하는 것은 「작업 폴더 밖 읽기」와 「임시 폴더 쓰기 · 실행」뿐이다. 그 전에는 「외부」 카드가 모두 「외부로 내보내기」였다
 */
export function outsideCritical(ctx: PolicyCtx, cmd: string): AskCritical {
  const bare = heredocBodiesRemoved(cmd)
  const crit = commandCritical(bare) ?? CRITICAL.find((c) => c.re.test(cmd))
  if (crit) return crit.key
  if (touchesSecret(cmd)) return 'money'
  if (/\/dev\b/.test(cmd) && /\b(tcp|udp)\b/i.test(cmd)) return 'outside'
  const o = { cwd: ctx.repo, home: os.homedir(), slashes: true }
  const lenient = commandKind(cmd, { ...o, inside: () => true })
  if (lenient === 'outside') return 'outside'
  if (lenient === 'delete') return 'delete'
  if (GIT_DIR_CD.test(cmd) || commandKind(cmd, { ...o, inside: placeCheck((p) => p.split(path.sep).some(globHitsGit)) }) === 'outside') return 'git'
  if (lenient === 'read' || lenient === 'web') return 'none'
  if (ctx.write === 'read') return 'outside'
  if (commandKind(cmd, { ...o, inside: placer([ctx.repo, ...TMP], { noGit: true }) }) === 'outside') return 'outside'
  return 'none'
}
const TMP_DEFAULT = [...new Set([os.tmpdir(), '/tmp'])]
let TMP = TMP_DEFAULT
/** 시험용: 임시 폴더 목록 바꾸기 (시험 폴더가 시스템 임시 폴더 안이라) */
export const setTempRoots = (roots?: string[]) => { TMP = roots ?? TMP_DEFAULT }

/**
 * commandKind 의 inside 로: 글자로 푼 자리와 링크를 따른 실제 자리 둘 다 hit 에 걸리지 않을 때만 안. 실제 자리를 모르거나(끊긴 링크 · 너무 긴 글)
 * 한 판정에서 본 경로가 너무 많으면 걸린 것으로 본다 (placer와 같이 모르면 묻는 쪽)
 */
function placeCheck(hit: (p: string) => boolean): (abs: string, raw?: string) => boolean {
  let n = 0
  return (abs, raw) => {
    if (++n > MAX_PATHS) return false
    const real = realPlace(raw ?? abs)
    return !!real && !hit(path.resolve(abs)) && !(raw && hit(raw)) && !hit(real)
  }
}
const MAX_PATHS = 2000
