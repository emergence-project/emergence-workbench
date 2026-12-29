/**
 * 격리 밖에서 도는 명령에 앱 설정 폴더(~/.config/research-workspace)가 보이면 한 번 묻는다 (2026-12-29 사용자 결정 「묻도록 막기」, 명세 157 C5).
 * 명령 판정은 셸의 경로만 읽고 프로그램이 받는 글(python3 -c · node -e · 히어독 · sed 의 w) 속은 읽지 않는다. 그래서 그 속의 경로로
 * 사용자의 설정을 묻지 않고 고칠 수 있었다. 여기서는 줄 전체의 글에서 그 폴더를 찾는다.
 * - 무거워지기만 한다: 허락과, 중앙이 답할 수 있는 물음만 사용자에게 묻는 카드로 바꾼다
 * - 이 대화의 작업 폴더(<설정 폴더>/agent-worktrees/<대화>)는 설정 폴더 안에 있어도 제 자리라 세지 않는다
 * - 보지 못하는 것: 코드가 이어 붙여 만든 경로, 셸의 무늬, 스크립트 파일의 속. 이것은 OS 격리가 막을 몫이다
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { commandKind, heredocBodiesRemoved } from '@rw/core'
import { userOnly } from './agentLoopback.js'
import { realPlace } from './agentPlaces.js'
import type { PolicyCtx, Verdict } from './agentPolicy.js'
import { defaultConfigDir } from './appKey.js'
import { t } from './i18n.js'

/** 폴더를 이름으로 적은 글. 이름만 든 글(커밋 메시지 · 찾는 글)은 세지 않게 .config 나 내 설정(personal)과 함께일 때만 */
const names = (s: string) => /research-workspace[\\/]+personal/i.test(s) || (/research-workspace/i.test(s) && /\.config(?![\w.-])/i.test(s))
/** 그 자리를 담은 환경 변수를 쓰는 글 (RW_CONFIG_DIR=… 로 정하거나 env -u 로 빼기만 하는 줄은 아니다) */
const VARIABLE = /(?<!-u\s+|unset\s+)\bRW_CONFIG_DIR(?!\w|=)/
const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const fold = (s: string) => s.normalize('NFC').toLowerCase()
const inside = (at: string, dir: string) => at === dir || at.startsWith(dir + path.sep)
/** 한 줄에서 볼 상대 경로 수의 한도: 판정은 서버에서 바로 돈다. 넘으면 묻는다 */
const MAX_WORDS = 2000

/** 줄의 글에 앱 설정 폴더가 보이는지. 이름은 대소문자를 가리지 않고 견준다 (맥의 디스크가 그렇다) */
export function showsSettings(repo: string, cmd: string): boolean {
  const home = os.homedir(), config = path.resolve(defaultConfigDir()), own = path.resolve(repo)
  const text = cmd.replace(/\$\{HOME\}|\$HOME(?!\w)/g, '~').replace(/(\s-C)(?=[~./])/g, '$1 ') // tar -C../.. 처럼 붙여 적은 옵션은 뗀다
  const forms = [own, ...(inside(own, home) ? [`~${own.slice(home.length)}`] : [])]
  const rest = forms.reduce((s, f) => s.replace(new RegExp(`${literal(f)}(?=$|[/\\s'"\`;:,)&|<>])`, 'g'), '.'), text)
  // 따옴표와 역슬래시로 나눠 적은 이름(research-""workspace)도 본다
  const joined = (s: string) => s.replace(/["'\\]/g, '')
  if (names(rest) || names(joined(rest)) || VARIABLE.test(text)) return true
  const places = [config, realPlace(config) ?? config].map(fold), mine = [own, realPlace(own) ?? own].map(fold)
  const seen = { home, own, config, hits: (at: string) => places.some((p) => inside(fold(at), p)) && !mine.some((m) => inside(fold(at), m)) }
  return leads(seen, text, bareWords(text)) || leads(seen, joined(text), new Set())
}

const words = (s: string) => s.split(/([\s'"`()[\]{},;:=|&<>]+)/)
/** 셸이 바로 읽는 낱말: 따옴표 안의 코드와 히어독의 본문을 뺀 것. 따옴표로 감싼 경로 하나는 낱말이다 */
function bareWords(text: string): Set<string> {
  const lines = text.includes('<<') ? text.slice(0, text.indexOf('\n') >>> 0) : text
  return new Set(words(lines.replace(/'([^']*)'|"([^"]*)"/g, (_, a?: string, b?: string) => { const s = a ?? b ?? ''; return /^[\w./~-]+$/.test(s) ? s : ' ' })))
}

/**
 * 줄에 적힌 경로가 설정 폴더로 가는지. cd · pushd 는 적힌 차례대로 따라가고, 차례가 분명하지 않은 줄(묶음 · || · popd)은 지나간 자리마다 푼다.
 * 코드 속의 상대 경로는 그 자리가 실제로 있거나 내 설정(personal)으로 갈 때만 센다: 코드의 import '../../x' 로 묻지 않게
 */
function leads(o: { home: string; own: string; config: string; hits: (at: string) => boolean }, text: string, bare: Set<string>): boolean {
  const unsure = /[()]|\|\|(?!\s*(?:exit|true)\b)|\bpopd\b|\b(?:cd|pushd)\s+-(?:\s|$)/.test(text)
  const all = words(text), done = new Set<string>()
  let from = [o.own], moving = false, moves = 0
  for (let i = 0; i < all.length; i += 2) {
    const word = all[i]!
    const move: boolean = moving && !!word && !/^-/.test(word)
    if (word) moving = word === 'cd' || word === 'pushd' || (moving && !move)
    if (/[;&|\n]/.test(all[i + 1] ?? '')) moving = false
    if (move && ++moves > MAX_MOVES) return true
    const absolute = /^(?:~(?=\/|$)|\/)/.test(word)
    const climbs = !absolute && /(?:^|\/)\.\.(?:\/|$)/.test(word)
    if (!move && !absolute && !climbs) continue
    const key = `${word}\n${from.length}\n${from.at(-1)}\n${move}`
    if (done.has(key)) continue
    done.add(key)
    if (climbs && done.size > MAX_WORDS) return true
    if (climbs && toMine(word)) return true
    const at = [...new Set(from.map((f) => path.resolve(f, word.replace(/^~/, o.home))))]
    if (at.some((p) => o.hits(p) && (move || absolute || bare.has(word) || p === o.config || there(o.config, p)))) return true
    if (move) from = unsure ? [...new Set([...from, ...at])].slice(-MAX_FROM) : at
  }
  return false
}
const MAX_FROM = 16, MAX_MOVES = 200
/** 위로 올라가 personal 로 가는 상대 경로: 코드 안에서 폴더를 옮긴 뒤일 수 있어 어디서 풀리는지 보지 않는다 */
const toMine = (word: string) => { const s = word.toLowerCase().split('/'), i = s.indexOf('personal'); return i > 0 && s.lastIndexOf('..', i) >= 0 }
/** 설정 폴더 바로 아래의 그 자리(대화의 작업 폴더들은 그 아래 대화 하나까지)가 있는지. 작업 폴더들의 뿌리 자체는 세지 않는다 (코드의 '..') */
function there(config: string, at: string): boolean {
  const segs = path.relative(config, at).split(path.sep), trees = segs[0] === 'agent-worktrees'
  if (segs[0] === '..' || (trees && segs.length < 2)) return false
  return fs.existsSync(path.join(config, ...segs.slice(0, trees ? 2 : 1)))
}

/** 명령 판정 v 를 설정 폴더가 보이는 줄에 맞춘다 (judge 가 부른다). 읽기만 하는 줄과 격리가 걸린 대화는 그대로 */
export function settingsAsk(ctx: PolicyCtx, cmd: string, v: Verdict): Verdict {
  if (v.kind === 'deny' || (v.kind === 'ask' && (v.bypass || userOnly(ctx, v))) || (ctx.sandboxed?.() && ctx.sandboxUp?.())) return v
  const kindOf = (c: string) => commandKind(c, { cwd: ctx.repo, home: os.homedir(), inside: () => true })
  const kind = kindOf(cmd)
  if (kind === 'read' || kind === 'web') return v
  // cat 이 받는 히어독의 본문은 파일에 적히는 자료다. 같은 줄에서 무엇을 돌리면 방금 적은 글이 돌 수 있어 본문도 본다
  const bare = heredocBodiesRemoved(cmd)
  if (!showsSettings(ctx.repo, bare !== cmd && kindOf(bare) !== 'run' ? bare : cmd)) return v
  const cut = (n: number) => (cmd.length > n ? `${cmd.slice(0, n)}…` : cmd)
  return { kind: 'ask', summary: cut(300), key: `outside:${cmd}`, label: t(`앱 설정 폴더 · ${cut(80)}`, `App settings folder · ${cut(80)}`), does: 'outside', once: true, critical: 'outside' }
}
