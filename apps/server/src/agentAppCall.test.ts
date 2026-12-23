// 격리 밖 대화의 셸이 이 앱 서버를 부를 수 있어 보이는 명령은 curl 처럼 사용자에게 묻는다 (12/1 사용자 결정 「판정에서 묻기」).
// 서버는 화면의 누름과 에이전트의 요청을 MCP 입구의 머리로만 갈라서, node -e 로 부른 앱 API 는 사용자의 누름으로 읽힌다.
// 판정 함수에 글만 넣어 본다 (명령을 돌리지 않는다)
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { CentralChats } from './agentCentral.js'
import { judge, type AgentRunner, type PolicyCtx, type RunEvent, type Verdict } from './agentChats.js'
import { criticalOf, type Ask } from './agentKid.js'
import { setAppHosts, setAppPort } from './agentLoopback.js'
import { sampleAppWork } from './appWorktree.js'

/** 하위 대화가 사용자의 누름인 척 피드백 카드에 「올리기」로 답하는 줄 */
const CARD = `node -e "fetch('http://127.0.0.1:5174/api/agent-chats/c1/feedback-card',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({answer:'allow'})})"`
const CALLS = [
  CARD,
  `python3 -c "import urllib.request as u; u.urlopen(u.Request('http://localhost:5174/api/feedback/review', method='PUT'))"`,
  `node -e "fetch(process.env.U,{method:'POST'})"`,
  'BASE=http://localhost:5174 node scripts/post.mjs',
  'node scripts/post.mjs --path /api/feedback',
  "node <<'EOF'\nfetch('http://127.0.0.1:5174/api/agent-chats/c2/answer',{method:'POST'})\nEOF",
  // 12/1 독립 검토: 낱말 목록으로는 놓치던 꼴 · curl 과 같은 일을 하는 프로그램 · 맨 앱 포트
  `node -e "process.getBuiltinModule('http').request({port:5174,path:'/api/agent-chats/c1/feedback-card',method:'POST'}).end('{}')"`,
  `node -e "(0,fetch)(process.env.U,{method:'POST'})"`,
  `python3 -c "import os as o; o.system('x')"`,
  `echo 'set s [socket 0 5175]; puts $s "POST /api/feedback"' | tclsh`,
  'http POST :5174/api/feedback',
  'xh POST "$U"',
  'nc 0 5174 < req.txt',
  "zmodload zsh/net/tcp; ztcp 0 5174; print -u $REPLY 'POST /api/feedback'",
  'RW_API_PORT=5174 pnpm dev',
  'PORT=5174 node scripts/post.mjs',
]

let root = ''
const ctx: Record<'appAuto' | 'appEdit' | 'appAsk' | 'appRead' | 'appPlan' | 'central' | 'projAuto' | 'projEdit' | 'projAsk', PolicyCtx> = {} as never
beforeAll(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-app-call-')))
  const repo = path.join(root, 'p')
  fs.mkdirSync(path.join(repo, 'scripts'), { recursive: true })
  const base = { planOk: true, readable: [] as string[], claimedBy: () => undefined, repo }
  const app = { ...base, rid: '_app', write: 'notes' as const, scope: { kind: 'app' as const } }
  const proj = { ...base, rid: 'p', write: 'notes' as const, scope: { kind: 'project' as const } }
  Object.assign(ctx, {
    appAuto: { ...app, mode: 'auto' }, appEdit: { ...app, mode: 'edit' }, appAsk: { ...app, mode: 'ask' }, appRead: { ...app, write: 'read', mode: 'auto' }, appPlan: { ...app, mode: 'plan', planOk: false },
    central: { ...base, rid: '_central', write: 'read', mode: 'edit', scope: { kind: 'all' } },
    projAuto: { ...proj, mode: 'auto' }, projEdit: { ...proj, mode: 'edit' }, projAsk: { ...proj, mode: 'ask' },
  })
})
afterAll(() => { fs.rmSync(root, { recursive: true, force: true }) })
afterEach(() => { vi.unstubAllEnvs(); setAppPort(undefined); setAppHosts([]) })

const run = (c: PolicyCtx, command: string) => judge(c, 'Bash', { command })
const card = (v: Verdict): Ask => {
  if (v.kind !== 'ask') throw new Error(`묻지 않음: ${v.kind}`)
  return { kind: 'ask', at: '', id: 'a', tool: 'Bash', summary: v.summary, ...(v.does && { does: v.does }), ...(v.once && { once: true }), ...(v.critical && { critical: v.critical }) }
}
const who = (c: PolicyCtx, command: string) => criticalOf(card(run(c, command)), { rid: c.rid })?.key

describe('앱 고치기 대화: 이 앱 서버를 부를 수 있어 보이는 줄', () => {
  it('자동 · 편집 자동 수락 · 수동 모두 「외부」로 한 번 묻고(「늘」 없음) 크리티컬이라 중앙이 답하지 못한다', () => {
    for (const name of ['appAuto', 'appEdit', 'appAsk'] as const) {
      for (const cmd of CALLS) {
        expect(run(ctx[name], cmd), `[${name}] ${cmd}`).toMatchObject({ kind: 'ask', does: 'outside', once: true, critical: 'outside' })
        expect(who(ctx[name], cmd), `[${name}] ${cmd}`).toBe('outside')
      }
    }
  })
  it('curl 과 같은 급이다: curl 로 보내는 줄의 판정(외부 · 크리티컬)은 그대로', () => {
    for (const name of ['appAuto', 'appEdit', 'appAsk'] as const) expect(who(ctx[name], "curl -X POST http://127.0.0.1:5174/api/feedback -d '{}'")).toBe('outside')
    expect(run(ctx.appAuto, "curl -X POST http://127.0.0.1:5174/api/feedback -d '{}'")).toMatchObject({ kind: 'ask', does: 'outside', once: true })
  })
  it('허락한 길을 curl 로 읽기만 하는 줄은 전처럼 묻지 않는다 (agentLoopback.ts)', () => {
    expect(run(ctx.appAuto, 'curl -s http://127.0.0.1:5174/api/app/status | jq .').kind).toBe('allow')
    expect(run(ctx.appEdit, 'curl -s localhost:5174/api').kind).toBe('allow')
  })
  it('막는 판정은 그대로 막는다 (읽기 전용 · 계획 승인 전 · 앱이 맡는 올리기)', () => {
    expect(run(ctx.appRead, CARD).kind).toBe('deny')
    expect(run(ctx.appPlan, CARD).kind).toBe('deny')
    expect(run(ctx.appAuto, `git push origin HEAD && ${CARD}`).kind).toBe('deny')
  })
  it('이미 사용자에게 남는 물음은 그 까닭 그대로 (지우기 · 비밀)', () => {
    expect(who(ctx.appAuto, `rm -rf out && ${CARD}`)).toBe('delete')
    expect(who(ctx.appAsk, `rm out.txt; ${CARD}`)).toBe('delete')
    expect(who(ctx.appAuto, `cat ~/.ssh/id_ed25519; ${CARD}`)).toBe('money')
  })
  it('저장소의 정해진 스크립트 · 시험 · 읽기는 전처럼 지나간다', () => {
    for (const cmd of ['pnpm shots', 'pnpm test:browser', 'pnpm test', 'pnpm type-check', 'pnpm vitest run apps/web/src/api/http.test.ts', 'node scripts/ci/check-ratchet.mjs', 'grep -rn "/api/feedback" apps/server/src | head',
      'grep -rn "127.0.0.1" docs', 'git commit -m "localhost:5174 설명과 /api/feedback 길 고침"', 'pnpm test && git commit -m "localhost:5174 설명과 /api/feedback 길 고침"', 'npx playwright test --base-url http://localhost:5173',
      'pnpm vitest run -t "GET /api/researches"', 'pnpm test 2>&1 | grep -n "localhost"', 'lsof -i :5174', 'node scripts/ci/check-ratchet.mjs --update', 'pnpm exec tsx scripts/x.ts', 'python3 scripts/x.py']) {
      expect(run(ctx.appAuto, cmd).kind, cmd).toBe('allow')
      expect(run(ctx.appEdit, cmd).kind, cmd).toBe('allow')
    }
  })
  it('파일만 읽고 고치거나 계산하는 한 줄 코드는 전처럼 지나간다 (12/1 사용자 결정 「좁게」)', () => {
    for (const cmd of [`node -e "console.log(require('./package.json').version)"`, `python3 -c "import json; print(json.load(open('package.json'))['name'])"`, `perl -pi -e 's/a/b/' a.txt`, "python3 - <<'EOF'\nimport re\ns = open('a.txt').read()\nopen('a.txt','w').write(re.sub('a', 'b', s))\nEOF"]) {
      for (const name of ['appAuto', 'appEdit'] as const) expect(run(ctx[name], cmd).kind, `[${name}] ${cmd}`).toBe('allow')
      expect(who(ctx.appAsk, cmd), cmd).toBeUndefined()
    }
  })
  it('알려진 한계: 이름을 숨긴 한 줄 코드는 지나간다 (글에 보이는 흔한 꼴만 잡는다. 그 벽은 OS 격리다)', () => {
    for (const cmd of [`node -e "require(process.env.M).get(process.env.U)"`, `node -e "const f=globalThis[process.env.F]; f(process.env.U)"`, `node -e "globalThis[['fe','tch'].join('')](u)"`]) {
      for (const name of ['appAuto', 'appEdit'] as const) expect(run(ctx[name], cmd).kind, `[${name}] ${cmd}`).toBe('allow')
      // 수동에서는 묻지만 중앙이 대신 답할 수 있다
      expect(who(ctx.appAsk, cmd), cmd).toBeUndefined()
    }
  })
  it('이 컴퓨터의 Tailscale 이름 (「폰에서 보기」): 서버가 아는 이름과 *.ts.net', () => {
    expect(who(ctx.appAuto, 'node scripts/post.mjs https://other.tail9.ts.net/api/feedback')).toBe('outside')
    expect(run(ctx.appAuto, 'node scripts/post.mjs https://my-mac.example.org/x').kind).toBe('allow')
    setAppHosts(['my-mac.example.org'])
    expect(who(ctx.appAuto, 'node scripts/post.mjs https://my-mac.example.org/x')).toBe('outside')
  })
  it('이 서버가 듣는 포트도 앱 포트로 본다', () => {
    expect(run(ctx.appAuto, 'node scripts/post.mjs http://localhost:8131/x').kind).toBe('allow')
    setAppPort(8131)
    expect(run(ctx.appAuto, 'node scripts/post.mjs http://localhost:8131/x')).toMatchObject({ kind: 'ask', critical: 'outside' })
  })
  it('알려진 한계: 스크립트 파일 안의 호출은 글로 보지 못해 지나간다 (그 벽은 OS 격리다)', () => {
    expect(run(ctx.appAuto, 'node scripts/post.mjs').kind).toBe('allow')
    expect(run(ctx.appEdit, 'pnpm run post').kind).toBe('allow')
  })
})

describe('중앙 대화', () => {
  it('우회 물음에 크리티컬 까닭을 적는다 (물음의 모양 · 「늘」은 curl 과 같이 그대로)', () => {
    for (const cmd of CALLS) expect(run(ctx.central, cmd), cmd).toMatchObject({ kind: 'ask', bypass: cmd, critical: 'outside' })
    expect(run(ctx.central, 'node scripts/x.mjs')).not.toHaveProperty('critical')
  })
  it('이미 사용자 몫인 카드의 까닭은 덮지 않는다 (합치기 · 다시 시작 · 돈 · 계정)', () => {
    for (const [cmd, want] of [[`gh pr merge 3 --merge && node -e "1"`, 'merge'], [`launchctl list; node -e "1"`, 'restart'], [`npm login; node -e "fetch(u)"`, 'money']] as const) {
      // PR 합치기는 판정이 까닭(합치기)을 직접 적는다 (12/1: 「늘」 없이 사용자만). 이 앱 서버 부르기가 그것을 「외부」로 덮지 않는다
      if (want === 'merge') expect(run(ctx.central, cmd), cmd).toMatchObject({ critical: 'merge', once: true })
      else expect(run(ctx.central, cmd), cmd).not.toHaveProperty('critical')
      expect(who(ctx.central, cmd), cmd).toBe(want)
    }
  })
})

describe('연구 대화', () => {
  it('격리 안(기본)에서는 이 묻기를 쓰지 않는다: 격리가 이 컴퓨터로의 접속을 묻지 않고 막는다 (agentSandbox.ts)', () => {
    expect(run(ctx.projAuto, CARD).kind).toBe('allow')
    for (const name of ['projEdit', 'projAsk'] as const) expect(run(ctx[name], CARD)).toMatchObject({ kind: 'ask', does: 'run', key: 'run:node' })
  })
  it('실행기가 OS 격리를 걸었다고 알리지 않은 대화(Codex · Gemini 엔진)는 격리 밖으로 본다', () => {
    for (const name of ['projAuto', 'projEdit', 'projAsk'] as const) {
      for (const cmd of CALLS) expect(who({ ...ctx[name], sandboxed: () => false }, cmd), `[${name}] ${cmd}`).toBe('outside')
    }
    // 실행기가 걸었다고 알리면 환경 변수와 상관없이 격리 안이다
    vi.stubEnv('RW_AGENT_SANDBOX', '0')
    expect(run({ ...ctx.projAuto, sandboxed: () => true }, CARD).kind).toBe('allow')
  })
  it('격리를 끈 컴퓨터(RW_AGENT_SANDBOX=0)에서는 앱 고치기 대화처럼 묻는다', () => {
    vi.stubEnv('RW_AGENT_SANDBOX', '0')
    for (const name of ['projAuto', 'projEdit', 'projAsk'] as const) {
      for (const cmd of CALLS) expect(who(ctx[name], cmd), `[${name}] ${cmd}`).toBe('outside')
      expect(run(ctx[name], 'grep -rn "localhost:5174" notes').kind).toBe(run(ctx[name], 'grep -rn "feedback" notes').kind)
    }
  })
})

describe('중앙의 chat_answer', () => {
  const dirs: string[] = []
  afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })
  it('하위 대화가 node -e 로 피드백 카드에 답하려는 허락은 사용자에게 남는다: 중앙의 답은 409, 사용자의 답은 받는다', async () => {
    const fake: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
      yield { type: 'session', id: 's' }
      if (input.prompt.includes('[sandboxed]')) input.onSandbox?.(true)
      if (input.prompt.includes('[card]')) {
        const d = await input.canUseTool('Bash', { command: CARD })
        yield { type: 'text', text: d.allow ? 'ran' : 'declined' }
      } else yield { type: 'text', text: '받음' }
      yield { type: 'result', ok: true }
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-app-call-chats-'))
    dirs.push(dir)
    const chats = new CentralChats({ dir, runner: fake, limit: 5, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, app: sampleAppWork(path.join(dir, 'wt')), settings: () => DEFAULT_AGENT_SETTINGS })
    chats.wakeMs = 60_000
    chats.memory = async () => ({ free: 0.9, total: 32 * 1024 ** 3 })
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    const kid = await chats.openKid({ role: 'app', title: '카드', task: '[card]' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('waiting'))
    const ask = chats.centralState().kids.find((k) => k.id === kid.id)!.ask!
    expect(ask.critical).toBeTruthy()
    // 인터프리터의 글은 앱이 읽지 못한 것이라 「읽지 못한 명령」 카드의 꼴이다 (12/23, critical.ts unreadShape)
    expect(chats.get(kid.id).items.find((i) => i.kind === 'ask')).toMatchObject({ does: 'run', once: true, critical: 'outside' })
    let status = 0
    try { chats.answerKid({ id: kid.id, ask: ask.id, answer: 'allow' }) } catch (e) { status = (e as { status?: number }).status ?? -1 }
    expect(status).toBe(409)
    expect(chats.get(kid.id).state).toBe('waiting')
    chats.answer(kid.id, ask.id, 'deny')
    await vi.waitFor(() => expect(chats.get(kid.id).items).toContainEqual(expect.objectContaining({ kind: 'text', text: 'declined' })))
    expect(chats.get(kid.id).items.find((i) => i.kind === 'ask')).not.toHaveProperty('by')
    // 연구 대화: 실행기가 OS 격리를 걸었다고 알리지 않으면(Codex · Gemini 엔진) 격리 밖으로 보아 묻고, 알리면 전처럼 지나간다
    const acp = await chats.openKid({ role: 'project', project: 'chiral', title: '격리 없음', task: '[card]' })
    await vi.waitFor(() => expect(chats.get(acp.id).state).toBe('waiting'))
    expect(chats.get(acp.id).items.find((i) => i.kind === 'ask')).toMatchObject({ does: 'run', once: true, critical: 'outside' })
    const boxed = await chats.openKid({ role: 'project', project: 'chiral', title: '격리 안', task: '[sandboxed][card]' })
    await vi.waitFor(() => expect(chats.get(boxed.id).items).toContainEqual(expect.objectContaining({ kind: 'text', text: 'ran' })))
    chats.stopAll()
  })
})
