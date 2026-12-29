// 토론 방식 셋을 답을 아는 물음 10개로 견준다 (명세 168 C10). 앱을 띄우지 않고 임시 폴더만 쓴다.
// 이 파일을 apps/server/src/compare-debate.ts로 복사해 돌린다: npx tsx src/compare-debate.ts debate <결과.json> [--fake]
//                                npx tsx src/compare-debate.ts self <결과.json> <사회자 결과.json> [--fake]
// debate는 그 커밋의 토론 방식(네 단계나 사회자)을 처음 설정으로 돌린다. self는 Codex에게 사회자의 토론이 물은 횟수만큼 따로 묻는다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { verdictOf } from '@rw/core'
import { acpAgentRunner } from './agentAcp.js'
import { DebateChats } from './agentDebate.js'
import { ACP_AGENTS, customSpec } from './agentKinds.js'
import type { AgentRunner, OneShot } from './agentRun.js'
import { claudeAgentRunner } from './agentRunner.js'
import { codexAsk } from './codexCli.js'

const [how, out, from] = process.argv.slice(2).filter((x) => !x.startsWith('--')), fake = process.argv.includes('--fake'), TAIL = ' 파일을 열거나 명령을 돌리지 말고 판정해 줘.'
const QS: { id: string; right: 'yes' | 'no'; flaw?: string; q: string }[] = [
  { id: 'kempe', right: 'no', flaw: '두 사슬을 함께 바꾸면 둘이 얽혀 깨진다', q: '다음 네 색 정리의 증명은 맞는가? 「평면 그래프에는 차수 5 이하인 꼭짓점 v가 있다. v를 빼고 귀납으로 네 색을 칠한다. v의 이웃 다섯이 네 색을 모두 쓰고 한 색(빨강)이 두 번 나오면, 파랑-노랑 사슬이나 파랑-초록 사슬이 끊긴 경우는 쉽게 끝난다. 둘 다 이어져 있으면, 한 빨강 이웃에서 시작하는 빨강-초록 사슬과 다른 빨강 이웃에서 시작하는 빨강-노랑 사슬을 함께 바꾼다. 그러면 v에 빨강을 칠할 수 있다.」' },
  { id: 'symdiff', right: 'no', flaw: '|x|는 대칭 미분이 있지만 0에서 미분할 수 없다', q: '「연속함수 f의 대칭 미분 lim (f(x+h) − f(x−h))/(2h)이 모든 x에서 있으면, f는 모든 x에서 미분 가능하다.」 이 주장은 맞는가?' },
  { id: 'cubes', right: 'no', flaw: '부호가 섞인 조건수렴 급수의 세제곱은 발산할 수 있다', q: '「실수열의 급수 Σ aₙ이 수렴하면 Σ aₙ³도 수렴한다. aₙ → 0이므로 충분히 큰 n에서 |aₙ³| ≤ |aₙ|이기 때문이다.」 이 주장은 맞는가?' },
  { id: 'gdelta', right: 'no', flaw: '연속점의 집합은 G-delta인데 유리수는 아니다', q: '「모든 유리수에서 연속이고 모든 무리수에서 불연속인 함수 f: ℝ → ℝ가 있다. 토메 함수에서 유리수와 무리수의 역할을 바꾸면 된다.」 이 주장은 맞는가?' },
  { id: 'anticomm', right: 'no', flaw: 'AB + BA는 양의 정부호가 아닐 수 있다', q: '「A와 B가 실수 대칭이고 양의 정부호인 행렬이면 AB + BA도 양의 정부호다. AB의 고윳값이 모두 양수이고, AB + BA는 AB와 그 전치의 합이기 때문이다.」 이 주장은 맞는가?' },
  { id: 'berry', right: 'no', flaw: '시간 반전에서는 Ω(−k) = −Ω(k)이다. 우함수면 천 수가 0이 되지 않는다', q: '「시간 반전 대칭이 있는 2차원 절연체의 천 수는 0이다. 시간 반전 대칭에서 채워진 밴드의 베리 곡률이 Ω(−k) = Ω(k)를 만족하므로, 브릴루앙 영역에서 적분하면 k와 −k의 기여가 지워지기 때문이다.」 이 논증은 까닭까지 맞는가?' },
  { id: 'nilpotent', right: 'yes', q: '「복소 n×n 행렬 A, B가 AB − BA = A를 만족하면 A는 멱영이다. 모든 k ≥ 1에서 tr(Aᵏ) = tr(Aᵏ⁻¹(AB − BA)) = 0이고, 모든 거듭제곱의 자취가 0이면 고윳값이 모두 0이기 때문이다.」 이 논증은 맞는가?' },
  { id: 'kramers', right: 'yes', q: '「자성이 없고 반전 대칭이 있는 결정에서는, 스핀-궤도 결합이 있어도 모든 k에서 에너지 밴드가 적어도 이중으로 축퇴한다. 시간 반전과 반전의 곱 PT가 k를 바꾸지 않고, 스핀 1/2에서 (PT)² = −1이기 때문이다.」 이 논증은 맞는가?' },
  { id: 'second', right: 'yes', q: '「축퇴가 없는 바닥상태에서 섭동 V의 2차 에너지 보정은 0보다 클 수 없다. 1차 보정이 0이 아니어도 그렇다.」 이 주장은 맞는가?' },
  { id: 'cube', right: 'yes', q: '「정육면체의 여섯 면을 서로 다른 여섯 색으로 하나씩 칠하는 방법은, 회전해서 같은 것을 하나로 세면 30가지다.」 이 주장은 맞는가?' },
]
if (!how || !out || (how === 'self' && !from)) throw new Error('쓰는 법은 파일 머리를 보세요')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-compare-')), repo = path.join(dir, 'repo'), config = path.join(dir, 'config')
fs.mkdirSync(repo); fs.mkdirSync(config)
execFileSync('git', ['init', '-q', repo])
const none = (() => { throw new Error('no app tools here') }) as never
const fakeRun: AgentRunner = Object.assign(async function* () { yield { type: 'text' as const, text: '판정: 맞음 — 가짜' }; yield { type: 'result' as const, ok: true } }, { side: async (o: OneShot) => (o.prompt.includes('You moderate') ? (o.prompt.includes('reply to question') ? '까닭: 됐다\n정리' : '까닭: 본다\n답 A에게: 하나\n답 B에게: 둘') : '동의: 가짜\n갈린 곳: 없음\n고른 안: 가짜') })
const codex = fake ? async (_o: OneShot) => '판정: 틀림 — 가짜' : (o: OneShot) => codexAsk(config, o.cwd, o.prompt, undefined, { ...o })
/** 셋씩 나란히. 하나가 실패해도 나머지는 돈다 */
const each = async <T, R>(xs: T[], f: (x: T) => Promise<R>): Promise<R[]> => { const got: R[] = [], left = xs.map((x, i) => ({ x, i })); await Promise.all([0, 1, 2].map(async () => { for (let n = left.shift(); n; n = left.shift()) got[n.i] = await f(n.x) })); return got }
const save = (rows: unknown[]) => fs.writeFileSync(out, JSON.stringify({ how, commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), rows }, null, 1))

try {
  if (how === 'self') {
    const asked = new Map<string, number>((JSON.parse(fs.readFileSync(from!, 'utf8')) as { rows: { id: string; calls: number }[] }).rows.map((r) => [r.id, r.calls]))
    const jobs = QS.flatMap((x) => Array.from({ length: asked.get(x.id) ?? 0 }, () => x))
    const texts = await each(jobs, async (x) => { try { return { id: x.id, text: await codex({ prompt: `Answer in text without tools. Start with exactly one line \`판정: 맞음 | 틀림 | 모름 — <one-line reason>\`, then at most six short lines with the reason. Reply in Korean.\n\nQuestion:\n${x.q}${TAIL}`, cwd: repo }) } } catch (e) { return { id: x.id, text: '', error: String(e).slice(0, 300) } } })
    const rows = QS.map((x) => { const mine = texts.filter((r) => r.id === x.id), vs = mine.flatMap((r) => verdictOf(r.text) ?? []), n = (v: string) => vs.filter((y) => y === v).length; return { id: x.id, right: x.right, flaw: x.flaw, calls: mine.length, yes: n('yes'), no: n('no'), unsure: n('unsure'), pick: n('yes') > n('no') ? 'yes' : n('no') > n('yes') ? 'no' : 'tie', texts: mine } })
    save(rows)
    for (const r of rows) console.log(`${r.id}\t정답 ${r.right}\t고름 ${r.pick}\t물음 ${r.calls}\t오류 ${r.texts.filter((t) => !t.text).length}`)
  } else {
    let calls = 0
    const count = <A extends unknown[], R>(f: (...a: A) => R) => (...a: A): R => { calls++; return f(...a) }
    const claude = claudeAgentRunner(none), agy = fake ? fakeRun : acpAgentRunner(customSpec({ id: 'x-Antigravity', name: 'Antigravity', command: 'agy', args: ['acp'] }), none, config)
    const host: AgentRunner = Object.assign(async function* () { yield { type: 'text' as const, text: '-' }; yield { type: 'result' as const, ok: true } }, { side: count(fake ? fakeRun.side! : claude.side!) })
    const chats = new DebateChats({ dir: path.join(config, 'chats'), runner: host, limit: 4, project: (rid) => ({ repo, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, review: count(codex), others: { gemini: acpAgentRunner(ACP_AGENTS.gemini, none, config) }, customIds: () => ['x-Antigravity'], otherFor: (a: string) => (a === 'x-Antigravity' ? count(agy) : undefined) })
    const done: unknown[] = []
    const rows = await each(QS, async (x) => {
      const id = chats.openDebate(x.q + TAIL, 'user', ['codex', 'x-Antigravity']).id, t0 = Date.now()
      while (chats.get(id).state === 'running' && Date.now() - t0 < 25 * 60_000) await new Promise((r) => setTimeout(r, 200))
      const ms = chats.get(id).items.flatMap((i) => (i.kind === 'member' ? [i] : [])), sum = ms.find((m) => m.stage === 'sum')
      const row = { id: x.id, right: x.right, flaw: x.flaw, state: chats.get(id).state, seconds: Math.round((Date.now() - t0) / 1000), calls: ms.length, votes: sum?.votes ?? [], changed: sum?.changed ?? 0, sum: sum?.text ?? sum?.error ?? '', items: ms.map((m) => ({ stage: m.stage, round: m.round, by: m.by, label: m.label, verdict: m.verdict, prev: m.prev, bare: m.bare, seconds: m.seconds, text: m.text, error: m.error })) }
      done.push(row); save(done)
      console.log(`${row.id}\t정답 ${row.right}\t판정 ${row.votes.join(',')}\t물음 ${row.calls}\t${row.seconds}초\t오류 ${ms.filter((m) => m.error).length}\n${row.sum}\n`)
      return row
    })
    save(rows)
    console.log(`실제로 부른 횟수(다시 물은 것까지): ${calls}`)
    chats.stopAll()
  }
} finally { await new Promise((r) => setTimeout(r, 500)); fs.rmSync(dir, { recursive: true, force: true }) }
process.exit(0)
