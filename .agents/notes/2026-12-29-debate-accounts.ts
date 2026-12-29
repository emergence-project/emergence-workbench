// 2026-12-29, PR #2216 앞의 코드(네 단계 토론)에서 돌렸다. 사회자가 조율하는 뒤로는 --rest의 단계 확인이 맞지 않는다
// 실제 계정으로 단체방 · 토론을 한 번씩 돌린다. 앱을 띄우지 않고, 쓰는 앱의 설정과 대화를 건드리지 않는다 (임시 폴더만).
// 이 파일을 apps/server/src/try-debate.ts로 복사해 돌린다: npx tsx src/try-debate.ts [--fake] [--rest]
// --rest: 단체방은 건너뛰고, 판정이 같아도 비판 · 수정까지 돌리고, 셋이 모두 답하는 3초 때 멈춘다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { acpAgentRunner } from './agentAcp.js'
import { DebateChats } from './agentDebate.js'
import { ACP_AGENTS, customSpec } from './agentKinds.js'
import type { AgentRunner, OneShot } from './agentRun.js'
import { claudeAgentRunner } from './agentRunner.js'
import { ChatUploads } from './chatUploads.js'
import { codexAsk } from './codexCli.js'

const fake = process.argv.includes('--fake'), rest = process.argv.includes('--rest')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-try-debate-')), repo = path.join(dir, 'repo'), config = path.join(dir, 'config')
fs.mkdirSync(repo); fs.mkdirSync(config)
execFileSync('git', ['init', '-q', repo])
const none = (() => { throw new Error('no app tools here') }) as never
const slow = (o: OneShot, text: string) => new Promise<string>((ok, no) => { const at = setTimeout(() => ok(text), 300); o.signal?.addEventListener('abort', () => { clearTimeout(at); no(new Error('killed')) }) })
const fakeRun: AgentRunner = Object.assign(async function* () { yield { type: 'text' as const, text: '판정: 맞음 — 가짜 TK-4821' }; yield { type: 'result' as const, ok: true } }, { side: (o: OneShot) => slow(o, '판정: 틀림 — 가짜 TK-4821') })
const agy = acpAgentRunner(customSpec({ id: 'x-Antigravity', name: 'Antigravity', command: 'agy', args: ['acp'] }), none, config)
const claude = claudeAgentRunner(none)
// 방장의 차례는 돌리지 않는다: 답을 모으는 참가자와 정리만 본다. Claude의 한 번 묻기(side)는 진짜다
const host: AgentRunner = Object.assign(async function* () { yield { type: 'session' as const, id: 'host' }; yield { type: 'text' as const, text: '(방장은 이 시험에서 돌리지 않음)' }; yield { type: 'result' as const, ok: true } }, { side: fake ? fakeRun.side! : claude.side! })
const uploads = new ChatUploads(path.join(config, 'up'))
const chats = new DebateChats({
  dir: path.join(config, 'chats'), runner: host, limit: 4, uploads, project: (rid) => ({ repo, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {},
  review: fake ? (o: OneShot) => slow(o, '판정: 맞음 — 가짜 TK-4821') : (o: OneShot) => codexAsk(config, o.cwd, o.prompt, undefined, { ...o }),
  others: { gemini: fake ? fakeRun : acpAgentRunner(ACP_AGENTS.gemini, none, config) }, customIds: () => ['x-Antigravity'], otherFor: (a: string) => (a === 'x-Antigravity' ? (fake ? fakeRun : agy) : undefined),
})
const until = async (what: string, ok: () => boolean, ms = 25 * 60_000) => { const t0 = Date.now(); while (!ok()) { if (Date.now() - t0 > ms) throw new Error(`기다리다 그만둠: ${what}`); await new Promise((r) => setTimeout(r, 200)) } }
const pass: string[] = [], fail: string[] = []
const check = (name: string, ok: boolean) => { (ok ? pass : fail).push(name); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`) }
const show = (id: string, from = 0) => { for (const x of chats.get(id).items.slice(from)) if (x.kind === 'member') console.log(`[${x.stage ?? 'room'} ${x.by}] ${x.seconds ?? '?'}s ${x.used ? `${x.used.model} ` : ''}${x.error ? `ERROR ${x.error}` : x.text}\n`) }
const members = (id: string) => chats.get(id).items.flatMap((x) => (x.kind === 'member' ? [x] : []))

try {
  const central = chats.talk('시작').id
  await until('중앙', () => chats.get(central).state === 'idle')
  chats.invite('x-Antigravity', 'user', 'talk')

  if (!rest) {
    const up = uploads.add('표.csv', Buffer.from('sample,Tc_K\nTK-4821,9.2\nTK-4822,7.1\n'))
    chats.send(central, { text: '@Codex랑 @Antigravity에게: 붙인 표에서 Tc가 가장 높은 시료 이름만 한 줄로 답해 줘. 파일을 열거나 명령을 돌리지 마.', attach: [{ kind: 'upload', ref: up.ref, label: '표.csv' }] })
    // 단체방과 토론은 서로 다른 대화라 함께 돌려 시간을 줄인다
  }
  const d = chats.openDebate('판정해 줘: 「모든 연속함수는 거의 모든 점에서 미분 가능하다」는 맞는가? 파일을 열거나 명령을 돌리지 마.', 'user', ['codex', 'x-Antigravity', 'claude-code']).id
  if (rest) chats.debateSettings(d, { skip: false })
  await Promise.all([
    until('방의 답', () => rest || members(central).length === 2 && members(central).every((x) => x.text || x.error)),
    until('토론', () => chats.get(d).state !== 'running'),
  ])
  console.log('\n## 1. 단체방: 올린 파일이 부른 둘에게 가는가')
  show(central)
  for (const x of members(central)) check(`방에서 ${x.by}가 첨부를 읽고 답함`, !!x.text?.includes('TK-4821'))
  console.log('\n## 2. 토론: 네 단계')
  show(d)
  check('토론이 정리까지 감', chats.get(d).state === 'idle' && members(d).some((x) => x.stage === 'sum' && !!x.text))
  for (const a of ['codex', 'x-Antigravity', 'claude-code'] as const) check(`토론에서 ${a}가 답함`, members(d).some((x) => x.by === a && x.stage === 'answer' && !!x.text))

  if (rest) for (const st of ['critique', 'revise'] as const) for (const a of ['codex', 'x-Antigravity', 'claude-code'] as const) check(`토론의 ${st}에서 ${a}가 답함`, members(d).some((x) => x.by === a && x.stage === st && !!x.text))

  console.log('\n## 3. 더 묻고 멈춘 뒤 끝내기: 프로세스가 남지 않고 앞 결론을 쓰는가')
  chats.send(d, { text: '둘째 물음: 0.999…는 1과 같은가?' })
  await new Promise((r) => setTimeout(r, fake ? 50 : rest ? 3000 : 8000))
  const kids = () => execFileSync('ps', ['-axo', 'pid=,ppid=,command='], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\n').map((l) => l.trim().split(/\s+/)).filter((x) => x.length > 2)
  const under = () => { const all = kids(), out: string[][] = []; let level = [String(process.pid)]; while (level.length) { const next = all.filter((x) => level.includes(x[1]!) && !x[2]!.endsWith('ps')); out.push(...next); level = next.map((x) => x[0]!) } return out }
  const was = under(), before = was.map((x) => x[0]!)
  console.log(`멈추기 직전에 돌던 것: ${was.map((x) => path.basename(x[2]!)).join(', ')}`)
  chats.stop(d)
  await new Promise((r) => setTimeout(r, fake ? 200 : 8000))
  const left = kids().filter((x) => before.includes(x[0]!) && !/esbuild|tsx/.test(x.join(' ')))
  console.log(`멈추기 전 자식 프로세스 ${before.length}개, 8초 뒤 남은 것: ${left.map((x) => path.basename(x[2]!)).join(', ') || '없음'}`)
  check('멈춘 뒤 프로세스가 남지 않음', !left.length)
  chats.endDebate(d)
  const log = chats.roomState().log.recent[0]
  check('기록의 물음과 결론이 첫 물음의 것', !!log?.q.includes('연속함수') && !!log.line)
} catch (e) { check(`끝까지 돎 (${e instanceof Error ? e.message : String(e)})`, false) } finally {
  chats.stopAll()
  await new Promise((r) => setTimeout(r, 1000))
  fs.rmSync(dir, { recursive: true, force: true })
  console.log(`\nPASS ${pass.length} · FAIL ${fail.length}${fail.length ? `: ${fail.join(' / ')}` : ''}`)
  process.exit(fail.length ? 1 : 0)
}
