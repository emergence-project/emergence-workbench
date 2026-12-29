/**
 * 격리 밖에서 도는 명령에 앱 설정 폴더(~/.config/research-workspace)가 보이면 한 번 묻는다 (2026-12-29 사용자 결정 「묻도록 막기」, 명세 157 C5).
 * 명령 판정은 셸의 경로만 읽고 프로그램이 받는 글(python3 -c · node -e · 히어독 · sed 의 w) 속은 읽지 않는다. 그래서 그 속의 경로로
 * 사용자의 설정을 묻지 않고 고칠 수 있었다. 여기서는 줄 전체의 글에서 그 폴더를 찾는다.
 * - 무거워지기만 한다: 허락과, 중앙이 답할 수 있는 물음만 사용자에게 묻는 카드로 바꾼다
 * - 이 대화의 작업 폴더(<설정 폴더>/agent-worktrees/<대화>)는 설정 폴더 안에 있어도 제 자리라 세지 않는다
 * - 보지 못하는 것: 코드가 이어 붙여 만든 경로, 스크립트 파일의 속. 이것은 OS 격리가 막을 몫이다
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { commandKind, heredocBodiesRemoved } from '@rw/core'
import { boxedBash } from './agentSandbox.js'
import { userOnly } from './agentLoopback.js'
import type { PolicyCtx, Verdict } from './agentPolicy.js'
import { defaultConfigDir } from './appKey.js'
import { t } from './i18n.js'

/** 폴더 이름과, 그 자리를 담은 환경 변수를 쓰는 글 (RW_CONFIG_DIR=… 로 정하기만 하는 줄은 아니다) */
const NAMED = /research-workspace|RW_CONFIG_DIR(?!\w|=)/i
/** 위로 올라가 내 설정(personal)으로 가는 상대 경로: 코드 안에서 폴더를 옮긴 뒤일 수 있어 어디서 풀리는지 보지 않는다 */
const CLIMBS_TO_MINE = /\.\.\/(?:[^\s'"`/]+\/)*personal(?![\w-])/i
const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** 이 대화의 작업 폴더를 적은 꼴(절대 경로 · ~ · $HOME)을 . 으로 바꾼다. 뒤에 붙은 ../ 는 남아 아래에서 걸린다 */
function withoutOwn(repo: string, text: string): string {
  const home = os.homedir(), own = path.resolve(repo)
  const forms = [own, ...(own.startsWith(`${home}/`) ? ['~', '$HOME', '${HOME}'].map((h) => h + own.slice(home.length)) : [])]
  return forms.reduce((s, f) => s.replace(new RegExp(`${literal(f)}(?=$|[/\\s'"\`;:,)&|<>])`, 'g'), '.'), text)
}

/** 줄의 글에 앱 설정 폴더가 보이는지 */
export function showsSettings(repo: string, cmd: string): boolean {
  // cat 이 받는 히어독의 본문은 파일에 적히는 자료다. 따옴표와 역슬래시로 나눠 적은 이름(research-""workspace)도 본다
  const own = withoutOwn(repo, heredocBodiesRemoved(cmd))
  const config = path.resolve(defaultConfigDir())
  for (const text of [own, own.replace(/["'\\]/g, '')]) {
    if (NAMED.test(text) || CLIMBS_TO_MINE.test(text) || text.includes(config)) return true
  }
  return climbs(repo, own, config)
}

/** 상대 경로가 설정 폴더로 올라가는지 (앱 고치기 대화는 ../.. 이 설정 폴더다). 없는 자리로 풀리는 글(import '../../x')은 세지 않는다 */
function climbs(repo: string, text: string, config: string): boolean {
  const trees = path.join(config, 'agent-worktrees')
  const inside = (at: string, dir: string) => at === dir || at.startsWith(dir + path.sep)
  if (!inside(path.resolve(repo), config)) return false
  for (const word of new Set(text.split(/[\s'"`()[\]{},;=|&<>]+/))) {
    if (!/(^|\/)\.\.(\/|$)/.test(word)) continue
    const at = path.resolve(repo, word)
    if (at === config) return true
    if (!inside(at, config) || inside(at, trees)) continue
    if (fs.existsSync(path.join(config, path.relative(config, at).split(path.sep)[0]!))) return true
  }
  return false
}

/** 명령 판정 v 를 설정 폴더가 보이는 줄에 맞춘다 (judge 가 부른다). 읽기만 하는 줄과 격리가 걸린 대화는 그대로 */
export function settingsAsk(ctx: PolicyCtx, cmd: string, v: Verdict): Verdict {
  if (v.kind === 'deny' || (v.kind === 'ask' && (v.bypass || userOnly(ctx, v))) || !showsSettings(ctx.repo, cmd) || boxedBash(ctx, cmd)) return v
  const kind = commandKind(cmd, { cwd: ctx.repo, home: os.homedir(), inside: () => true })
  if (kind === 'read' || kind === 'web') return v
  const cut = (n: number) => (cmd.length > n ? `${cmd.slice(0, n)}…` : cmd)
  return { kind: 'ask', summary: cut(300), key: `outside:${cmd}`, label: t(`앱 설정 폴더 · ${cut(80)}`, `App settings folder · ${cut(80)}`), does: 'outside', once: true, critical: 'outside' }
}
