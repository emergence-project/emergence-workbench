// 지침 제안 카드 (명세 126 2단계): guide_propose는 카드를 열 뿐이고, 사용자가 승인해야 파일에 들어간다.
// 프로젝트 대화는 제 프로젝트의 지침만, 중앙은 공통 규칙만 제안한다. 에이전트의 요청으로는 답하지 못한다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { formsForChat, LIBRARY_RID, MY_GUIDE_IDS } from '@rw/core'
import { APP_RID, CENTRAL_RID, type Chat, type ChatItem } from '@rw/core/contract/agentChats'
import type { MyGuideView } from '@rw/core/contract/settings'
import type { AgentRunner, RunEvent } from './agentChats.js'
import { checkWorkbench } from './agentCheck.js'
import type { Stored } from './agentChatsBase.js'
import { applyGuideEdits, guideScope, openGuideCard } from './agentGuideCard.js'
import { commonRulesPath } from './agentRules.js'
import { buildApp } from './app.js'
import { injectFetch } from './injectFetch.js'
import { createMcpServer } from './mcp.js'
import { myGuidePath } from './myGuides.js'
import { isResearchWrite } from './mcpToolKinds.js'
import { SCREEN } from './testPassword.js'
import { Workbench } from './workbench.js'

const tmp: string[] = []
const apps: ReturnType<typeof buildApp>[] = []
afterEach(async () => {
  for (const a of apps.splice(0)) await a.close()
  for (const d of tmp.splice(0)) fs.rmSync(d, { recursive: true, force: true })
})
type Card = Extract<ChatItem, { kind: 'guide' }>
const LOCKED = '---\nstatus: accepted\nlocked: true\n---\n# 표기\n\n- 단위는 eV.\n'

async function setup() {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'guidecard-'))
  tmp.push(root)
  const prompts: string[] = []
  const runner: AgentRunner = async function* (o): AsyncIterable<RunEvent> {
    prompts.push(JSON.stringify(o))
    yield { type: 'session', id: 's1' }
    yield { type: 'text', text: 'ok' }
    yield { type: 'result', ok: true }
  }
  const configDir = path.join(root, 'config')
  const app = buildApp({ configDir, agentRunner: runner })
  apps.push(app)
  const chatOf = async (id: string): Promise<Chat> => (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat
  const idle = (id: string) => vi.waitFor(async () => expect((await chatOf(id)).state).toBe('idle'))
  const project = async (title: string) => (await app.inject({ method: 'POST', url: '/api/researches/new', payload: { title, parent: root } })).json().id as string
  const rid = await project('A'), other = await project('B')
  const repo = (id: string) => (app.inject({ method: 'GET', url: '/api/researches' })).then((r) => (r.json().researches as { id: string; path: string }[]).find((x) => x.id === id)!.path.replace(/^~/, os.homedir()))
  const dir = await repo(rid), agents = path.join(dir, 'AGENTS.md'), rule = path.join(dir, 'workbench/rules/notation.md')
  fs.writeFileSync(agents, '# 지침\n\n- 그림은 PNG로 저장한다.\n- 단위를 적는다.\n')
  fs.mkdirSync(path.dirname(rule), { recursive: true })
  fs.writeFileSync(rule, LOCKED)
  const made = await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid, text: '안녕', scope: { kind: 'project' } } })
  expect(made.statusCode, made.body).toBe(200)
  const chat = made.json().chat.id as string
  const central = (await app.inject({ method: 'POST', url: '/api/agent-central/messages', payload: { text: '안녕' } })).json().chat.id as string
  await idle(chat); await idle(central)
  const propose = (payload: Record<string, unknown>) => app.inject({ method: 'POST', url: '/api/agent-central/guide/add', payload })
  const answer = (id: string, card: string, a: 'approve' | 'reject' | 'say', headers?: Record<string, string>, more: { texts?: string[]; note?: string } = {}) => app.inject({ method: 'POST', url: `/api/agent-chats/${id}/guide-card`, payload: { card, answer: a, ...more }, headers: headers ?? SCREEN })
  const cards = async (id: string): Promise<Card[]> => (await chatOf(id)).items.filter((it): it is Card => it.kind === 'guide')
  const say = async (id: string, text: string) => { expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/messages`, payload: { text } })).statusCode).toBe(200); await idle(id) }
  return { app, configDir, dir, rid, other, chat, central, agents, rule, propose, answer, cards, chatOf, say, prompts }
}
const EDIT = { old: 'PNG', new: 'PDF(벡터)' }

describe('지침 제안 카드', () => {
  it('제안은 카드를 열 뿐 파일을 바꾸지 않고, 에이전트의 승인은 거절한다. 사용자가 승인하면 들어간다 (C4)', async () => {
    const s = await setup(), before = fs.readFileSync(s.agents, 'utf8')
    const r = await s.propose({ chat: s.chat, file: 'AGENTS.md', edits: [EDIT, { old: '', new: '- 캡션에 스크립트를 적는다.' }], why: '그림 형식' })
    expect(r.statusCode, r.body).toBe(200)
    const card = r.json().card as string
    expect((await s.propose({ chat: s.chat, file: 'AGENTS.md', edits: [EDIT, { old: '', new: '- 캡션에 스크립트를 적는다.' }] })).json().card).toBe(card)
    expect(fs.readFileSync(s.agents, 'utf8')).toBe(before)
    expect((await s.cards(s.chat))[0]).toMatchObject({ guide: { file: 'AGENTS.md', why: '그림 형식', parts: [{ old: '- 그림은 PNG로 저장한다.', new: '- 그림은 PDF(벡터)로 저장한다.' }, { old: '', new: '- 캡션에 스크립트를 적는다.' }] } })
    const row = ((await s.app.inject({ method: 'GET', url: '/api/agent-chats' })).json().chats as { id: string }[]).find((c) => c.id === s.chat)
    expect(row).toMatchObject({ asks: true, waiting: { kind: 'question', text: '지침을 바꿀까요? · AGENTS.md' } })

    expect((await s.answer(s.chat, card, 'approve', { 'x-rw-agent': 'claude' })).statusCode).toBe(403)
    expect(fs.readFileSync(s.agents, 'utf8')).toBe(before)
    expect((await s.answer(s.chat, card, 'approve')).statusCode).toBe(200)
    expect(fs.readFileSync(s.agents, 'utf8')).toBe('# 지침\n\n- 그림은 PDF(벡터)로 저장한다.\n- 단위를 적는다.\n- 캡션에 스크립트를 적는다.\n')
    expect((await s.cards(s.chat))[0]).toMatchObject({ answer: 'applied' })
    expect((await s.answer(s.chat, card, 'approve')).statusCode).toBe(409)
  })

  it('프로젝트 대화는 공통 규칙과 다른 프로젝트를, 중앙은 프로젝트 지침을 제안하지 못한다 (C5)', async () => {
    const s = await setup()
    expect((await s.propose({ chat: s.chat, file: 'common', edits: [EDIT] })).statusCode).toBe(403)
    for (const file of [`../${s.other}/AGENTS.md`, 'STATUS.md', 'workbench/rules/../../AGENTS.md']) expect((await s.propose({ chat: s.chat, file, edits: [EDIT] })).statusCode, file).toBe(404)
    expect((await s.propose({ file: 'AGENTS.md', edits: [EDIT] })).statusCode).toBe(403)
    expect((await s.propose({ chat: s.central, file: 'AGENTS.md', edits: [EDIT] })).statusCode).toBe(403)
    expect([...await s.cards(s.chat), ...await s.cards(s.central)]).toEqual([])
  })

  it('중앙이 낸 공통 규칙은 승인하면 설정과 같은 길로 저장된다', async () => {
    const s = await setup(), file = commonRulesPath(s.configDir)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, '---\ntitle: 공통\nstatus: draft\n---\n\n1. 단위를 적는다.\n')
    const r = await s.propose({ file: 'common', edits: [{ old: '', new: '2. 출처를 적는다.' }] })
    expect(r.statusCode, r.body).toBe(200)
    expect(fs.readFileSync(file, 'utf8')).not.toContain('출처')
    expect((await s.answer(s.central, r.json().card, 'approve')).statusCode).toBe(200)
    expect(fs.readFileSync(file, 'utf8')).toMatch(/status: accepted[\s\S]*1\. 단위를 적는다\.\n2\. 출처를 적는다\.\n$/)
  })

  it('잠긴 지침은 승인한 한 번만 들어가고 잠금은 남는다', async () => {
    const s = await setup()
    const card = (await s.propose({ chat: s.chat, file: 'workbench/rules/notation.md', edits: [{ old: 'eV', new: 'meV' }] })).json().card
    expect((await s.cards(s.chat))[0]).toMatchObject({ guide: { locked: true } })
    expect((await s.answer(s.chat, card, 'approve')).statusCode).toBe(200)
    expect(fs.readFileSync(s.rule, 'utf8')).toBe(LOCKED.replace('eV', 'meV'))
  })

  it('그새 파일이 바뀌었으면 넣지 않고, 그 결과와 반려를 다음 말에 한 번 알린다', async () => {
    const s = await setup()
    const a = (await s.propose({ chat: s.chat, file: 'AGENTS.md', edits: [EDIT] })).json().card
    const b = (await s.propose({ chat: s.chat, file: 'workbench/rules/notation.md', edits: [{ old: 'eV', new: 'meV' }] })).json().card
    fs.appendFileSync(s.agents, '- 바깥에서.\n')
    const outside = fs.readFileSync(s.agents, 'utf8')
    expect((await s.answer(s.chat, a, 'approve')).statusCode).toBe(200)
    expect((await s.answer(s.chat, b, 'reject')).statusCode).toBe(200)
    expect(fs.readFileSync(s.agents, 'utf8')).toBe(outside)
    expect(fs.readFileSync(s.rule, 'utf8')).toBe(LOCKED)
    expect((await s.cards(s.chat)).map((c) => c.answer)).toEqual(['stale', 'rejected'])
    s.prompts.length = 0
    await s.say(s.chat, '이어서'); await s.say(s.chat, '또')
    expect(s.prompts[0]).toContain('the file had changed since the proposal')
    expect(s.prompts[0]).toContain('the user rejected it')
    expect(s.prompts[1]).not.toContain('guidance card')
  })

  it('새 결정: 「새 파일」 카드만 열고, 승인하면 형식에 맞는 파일이 생긴다. 옛 결정은 상태만 superseded로 바뀐다 (12/28)', async () => {
    const s = await setup(), at = (f: string) => path.join(s.dir, f)
    const OLD = 'workbench/decisions/2026-01-02-png.md', NEW = 'workbench/decisions/2026-12-28-figure-format.md'
    fs.mkdirSync(path.dirname(at(OLD)), { recursive: true })
    fs.writeFileSync(at(OLD), '---\nstatus: accepted\n---\n\n# 그림은 PNG로\n\n옛 까닭.\n')
    const text = '# 그림은 PDF로 저장한다\n\n작은 글자가 흐려진다.'
    // 머리말 · 제목 없는 글 · 이름 꼴 · 이미 있는 결정 · 결정이 아닌 replaces는 카드를 열지 않는다
    for (const [file, body, more, code] of [[NEW, `---\nstatus: accepted\n---\n${text}`, {}, 400], [NEW, '제목 없음', {}, 400], ['workbench/decisions/Figure Format.md', text, {}, 404], [OLD, text, {}, 409], [NEW, text, { replaces: 'AGENTS.md' }, 404], ['workbench/rules/figures.md', text, { replaces: OLD }, 400]] as const) {
      expect((await s.propose({ chat: s.chat, file, edits: [{ old: '', new: body }], ...more })).statusCode, `${file} ${body}`).toBe(code)
    }
    const r = await s.propose({ chat: s.chat, file: NEW, edits: [{ old: '', new: text }], replaces: OLD })
    expect(r.statusCode, r.body).toBe(200)
    expect(fs.existsSync(at(NEW))).toBe(false)
    expect((await s.cards(s.chat))[0]).toMatchObject({ guide: { fresh: 'decision', replaces: { file: OLD, title: '그림은 PNG로' }, parts: [{ old: '', new: text }] } })
    const row = ((await s.app.inject({ method: 'GET', url: '/api/agent-chats' })).json().chats as { id: string }[]).find((c) => c.id === s.chat)
    expect(row).toMatchObject({ waiting: { text: `새 결정을 남길까요? · ${NEW}` } })
    expect((await s.answer(s.chat, r.json().card, 'approve')).statusCode).toBe(200)
    expect(fs.readFileSync(at(NEW), 'utf8')).toBe(`---\nstatus: accepted\n---\n\n${text}\n`)
    expect(fs.readFileSync(at(OLD), 'utf8')).toBe('---\nstatus: superseded\n---\n\n# 그림은 PNG로\n\n옛 까닭.\n')
    s.prompts.length = 0
    await s.say(s.chat, '이어서')
    expect(s.prompts[0]).toContain('the app created the file with status: accepted')
    expect(s.prompts[0]).toContain(`${OLD} is now status: superseded`)
    // 만든 파일은 형식 점검에 걸리지 않는다
    expect(checkWorkbench(new Workbench(path.join(s.dir, 'workbench'))).diagnostics.filter((x) => x.file.includes('decisions/'))).toEqual([])
  })

  it('새 파일의 승인: 그새 같은 이름이 생겼거나 옛 결정이 바뀌었으면 아무것도 쓰지 않는다', async () => {
    const s = await setup(), at = (f: string) => path.join(s.dir, f), RULE = 'workbench/rules/figures.md', OLD = 'workbench/decisions/2026-01-02-png.md', NEW = 'workbench/decisions/2026-12-28-pdf.md'
    fs.mkdirSync(path.dirname(at(OLD)), { recursive: true })
    fs.writeFileSync(at(OLD), '---\nstatus: accepted\n---\n\n# 옛\n')
    const rule = (await s.propose({ chat: s.chat, file: RULE, edits: [{ old: '', new: '# 그림\n\n- PDF로.' }] })).json().card
    const dec = (await s.propose({ chat: s.chat, file: NEW, edits: [{ old: '', new: '# 새' }], replaces: OLD })).json().card
    fs.writeFileSync(at(RULE), '# 남이 만든 규칙\n')
    fs.appendFileSync(at(OLD), '\n덧붙임.\n')
    await s.answer(s.chat, rule, 'approve'); await s.answer(s.chat, dec, 'approve')
    expect((await s.cards(s.chat)).map((c) => c.answer)).toEqual(['stale', 'stale'])
    expect(fs.readFileSync(at(RULE), 'utf8')).toBe('# 남이 만든 규칙\n')
    expect(fs.existsSync(at(NEW))).toBe(false)
    expect(fs.readFileSync(at(OLD), 'utf8')).toContain('status: accepted')
  })

  it('고친 글로 승인하면 고친 글이 들어가고, 에이전트가 그 글과 의견을 바로 받는다 (12/28)', async () => {
    const s = await setup()
    const card = (await s.propose({ chat: s.chat, file: 'AGENTS.md', edits: [EDIT, { old: '', new: '- 캡션을 적는다.' }] })).json().card
    s.prompts.length = 0
    const texts = ['- 그림은 PDF로 저장한다. 사진은 PNG로 둔다.', '- 캡션을 적는다.']
    expect((await s.answer(s.chat, card, 'approve', { 'x-rw-agent': 'claude' }, { texts })).statusCode).toBe(403)
    expect((await s.answer(s.chat, card, 'approve', undefined, { texts: ['하나'] })).statusCode).toBe(400)
    expect((await s.answer(s.chat, card, 'approve', undefined, { texts, note: '사진은 예외입니다' })).statusCode).toBe(200)
    expect(fs.readFileSync(s.agents, 'utf8')).toBe(`# 지침\n\n${texts[0]}\n- 단위를 적는다.\n${texts[1]}\n`)
    expect((await s.cards(s.chat))[0]).toMatchObject({ answer: 'applied', texts, note: '사진은 예외입니다' })
    await vi.waitFor(() => expect(s.prompts).toHaveLength(1))
    for (const x of ['The user edited your text', '사진은 PNG로 둔다', '사진은 예외입니다', 'the user approved it']) expect(s.prompts[0]).toContain(x)
    expect(s.prompts[0]).not.toContain('> - 캡션을 적는다')
  })

  it('의견만 보내면 파일은 그대로이고 카드가 닫히며, 에이전트가 바로 이어서 일한다 (12/28)', async () => {
    const s = await setup(), before = fs.readFileSync(s.agents, 'utf8')
    const card = (await s.propose({ chat: s.chat, file: 'AGENTS.md', edits: [EDIT] })).json().card
    s.prompts.length = 0
    expect((await s.answer(s.chat, card, 'say')).statusCode).toBe(400)
    expect((await s.answer(s.chat, card, 'say', { 'x-rw-agent': 'claude' }, { note: '몰래' })).statusCode).toBe(403)
    expect((await s.answer(s.chat, card, 'say', undefined, { note: '왜 PDF인가요?' })).statusCode).toBe(200)
    expect(fs.readFileSync(s.agents, 'utf8')).toBe(before)
    expect((await s.cards(s.chat))[0]).toMatchObject({ answer: 'said', note: '왜 PDF인가요?' })
    await vi.waitFor(() => expect(s.prompts).toHaveLength(1))
    for (const x of ['sent a comment instead', '왜 PDF인가요?']) expect(s.prompts[0]).toContain(x)
    // 거절에도 의견이 함께 간다
    await vi.waitFor(async () => expect((await s.chatOf(s.chat)).state).toBe('idle'))
    const next = (await s.propose({ chat: s.chat, file: 'AGENTS.md', edits: [EDIT] })).json().card
    await s.answer(s.chat, next, 'reject', undefined, { note: '그대로 둡니다' })
    await vi.waitFor(() => expect(s.prompts).toHaveLength(2))
    for (const x of ['the user rejected it', '그대로 둡니다']) expect(s.prompts[1]).toContain(x)
  })

  it('옛 글이 없거나 여러 번 나오거나 바뀌는 것이 없으면 거절하고, 줄바꿈이 다른 파일도 맞춘다', () => {
    expect(() => applyGuideEdits('a\nb\n', [{ old: 'x', new: 'y' }])).toThrow(/수정 1/)
    expect(() => applyGuideEdits('a a\n', [{ old: 'a', new: 'y' }])).toThrow(/여러 번/)
    expect(() => applyGuideEdits('a\n', [{ old: 'a', new: 'a' }])).toThrow(/바뀌는 글/)
    expect(applyGuideEdits('a\r\nb\r\nc\r\n', [{ old: 'a\nb', new: 'a\nd' }])).toEqual({ body: 'a\nd\nc\n', parts: [{ old: 'b', new: 'd' }] })
  })

  // 명세 157 PR 3: 앱에 든 지침
  const RESEARCH = 'app:research', SAFE = '**Manuscripts and raw data are protected.**'
  const mine = async (s: Awaited<ReturnType<typeof setup>>, id: string) => ((await s.app.inject({ method: 'GET', url: '/api/settings/my-guides' })).json().guides as MyGuideView[]).find((g) => g.id === id)!
  const useGuide = (s: Awaited<ReturnType<typeof setup>>, id: string, payload: object) => s.app.inject({ method: 'POST', url: `/api/settings/my-guides/${id}/use`, headers: SCREEN, payload })

  it('앱 지침: 대화는 자기가 받는 글만 제안하고, 앱 개발 대화는 제안하지 못한다 (157 C11)', () => {
    const ok = (rid: string) => MY_GUIDE_IDS.filter((id) => { try { guideScope(rid, `app:${id}`); return true } catch { return false } })
    expect(ok(CENTRAL_RID)).toEqual(['working-principles', 'core-principles', 'forms'])
    expect(ok('p')).toEqual(['research', 'forms'])
    expect(ok(LIBRARY_RID)).toEqual(['library', 'forms'])
    expect(ok(APP_RID)).toEqual([])
    for (const rid of ['p', CENTRAL_RID, LIBRARY_RID, APP_RID]) expect(() => guideScope(rid, 'app:other')).toThrow()
    expect(() => guideScope(LIBRARY_RID, 'AGENTS.md')).toThrow()
  })

  it('앱 지침: 승인해야 내 글이 되고 앱의 글과 라이브러리의 글은 그대로다. 다음 제안은 내 글에 겹친다 (157 C11)', async () => {
    const s = await setup(), before = await mine(s, 'research')
    const add = (line: string) => s.propose({ chat: s.chat, file: RESEARCH, edits: [{ old: '', new: line }] })
    const r = await add('- FIRST')
    expect(r.statusCode, r.body).toBe(200)
    expect((await mine(s, 'research')).mine).toBeNull()
    expect((await s.answer(s.chat, r.json().card, 'approve', { 'x-rw-agent': 'claude' })).statusCode).toBe(403)
    expect((await s.answer(s.chat, r.json().card, 'approve')).statusCode).toBe(200)
    const after = await mine(s, 'research')
    expect(after.app).toBe(before.app)
    expect(after.mine).toMatchObject({ using: 'mine', changed: false }); expect(after.mine!.body).toMatch(/- FIRST$/)
    expect((await mine(s, 'library')).mine).toBeNull()
    const two = (await add('- SECOND')).json().card
    expect((await s.cards(s.chat))[1]!.guide.safety).toBeUndefined()
    await s.answer(s.chat, two, 'approve')
    expect((await mine(s, 'research')).mine!.body).toMatch(/- FIRST\n- SECOND$/)
    s.prompts.length = 0
    await s.say(s.chat, '이어서')
    expect(s.prompts[0]).toContain('new conversations receive this text')
    // 거절하면 그대로다
    const no = (await add('- THIRD')).json().card
    await s.answer(s.chat, no, 'reject')
    expect((await mine(s, 'research')).mine!.body).not.toContain('THIRD')
  })

  it('앱 지침: 빠지는 안전 규칙을 카드에 싣고, 카드에서 고쳐 더 빼면 넣지 않는다 (157 C6)', async () => {
    const s = await setup(), line = (await mine(s, 'research')).app.split('\n').find((l) => l.includes(SAFE))!
    const cut = (await s.propose({ chat: s.chat, file: RESEARCH, edits: [{ old: line, new: '- Be careful.' }] })).json().card
    expect((await s.cards(s.chat))[0]!.guide.safety).toEqual([line.replace(/^- /, '')])
    await s.answer(s.chat, cut, 'reject')
    // 그 줄에 붙여 고친 카드: 사용자가 카드에서 그 줄을 지우면 막는다
    const keep = (await s.propose({ chat: s.chat, file: RESEARCH, edits: [{ old: line, new: `${line}\n- MORE` }] })).json().card
    expect((await s.cards(s.chat))[1]!.guide).not.toHaveProperty('safety')
    expect((await s.answer(s.chat, keep, 'approve', undefined, { texts: ['- MINE'] })).statusCode).toBe(200)
    expect((await mine(s, 'research')).mine!.body).toContain(SAFE)
  })

  it('앱 지침: 카드를 연 뒤 내 글이 바뀌었으면 넣지 않고, 되돌려 둔 내 글이 있으면 카드에 적는다 (157 C11)', async () => {
    const s = await setup(), edit = (new_: string) => ({ chat: s.chat, file: RESEARCH, edits: [{ old: '', new: new_ }] })
    const old = (await s.propose(edit('- OLD'))).json().card
    const g = await mine(s, 'research')
    expect((await s.app.inject({ method: 'PUT', url: '/api/settings/my-guides/research', headers: SCREEN, payload: { body: 'SCREEN TEXT', baseHash: g.hash, appHash: g.appHash } })).statusCode).toBe(200)
    await s.answer(s.chat, old, 'approve')
    expect((await s.cards(s.chat))[0]).toMatchObject({ answer: 'stale' })
    expect((await mine(s, 'research')).mine!.body).toBe('SCREEN TEXT')
    expect((await useGuide(s, 'research', { use: 'app', baseHash: (await mine(s, 'research')).hash })).statusCode).toBe(200)
    await s.propose(edit('- NEW'))
    expect((await s.cards(s.chat))[1]!.guide.over).toBe(true)
    // 맞지 않는 옛 글에는 지금 글을 함께 준다
    const bad = await s.propose({ chat: s.chat, file: RESEARCH, edits: [{ old: 'NOT THERE', new: 'x' }] })
    expect(bad.statusCode).toBe(400); expect(bad.json().error).toContain(SAFE)
  })

  it('앱 지침: 내 글을 고친 카드를 승인해도 기본 설정이 바뀌었다는 표시는 남는다', async () => {
    const s = await setup(), g = await mine(s, 'research')
    const old = { body: 'MINE', baseHash: g.hash, appHash: '0123456789abcdef' }
    expect((await s.app.inject({ method: 'PUT', url: '/api/settings/my-guides/research', headers: SCREEN, payload: old })).statusCode).toBe(200)
    expect((await mine(s, 'research')).mine).toMatchObject({ using: 'mine', changed: true })
    const card = (await s.propose({ chat: s.chat, file: RESEARCH, edits: [{ old: '', new: '- NEW' }] })).json().card
    expect((await s.answer(s.chat, card, 'approve')).statusCode).toBe(200)
    expect((await mine(s, 'research')).mine).toMatchObject({ body: 'MINE\n- NEW', using: 'mine', changed: true })
  })

  it('앱 지침: 읽지 못한 내 글이 있으면 제안도 승인도 받지 않고 그 글을 그대로 둔다', async () => {
    const s = await setup(), edit = { chat: s.chat, file: RESEARCH, edits: [{ old: '', new: '- NEW' }] }, file = myGuidePath(s.configDir, 'research')
    const card = (await s.propose(edit)).json().card, broken = '---\nuse: [mine\n---\n\nMY OWN WORDS\n'
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, broken)
    expect((await mine(s, 'research')).mine).toMatchObject({ problem: 'unreadable' })
    const r = await s.propose(edit)
    expect(r.statusCode).toBe(409); expect(r.json().error).toContain('읽지 못해')
    await s.answer(s.chat, card, 'approve')
    expect(fs.readFileSync(file, 'utf8')).toBe(broken)
  })

  it('앱 지침: 양식에 더한 줄은 모든 양식의 규칙에 들어가 대화가 처음부터 받는다 (157 C11)', async () => {
    const s = await setup(), LINE = '- 물리량은 SI 단위로 적는다.', before = (await mine(s, 'forms')).app.trim()
    const card = (await s.propose({ chat: s.chat, file: 'app:forms', edits: [{ old: '', new: LINE }] })).json().card
    await s.answer(s.chat, card, 'approve')
    const body = (await mine(s, 'forms')).mine!.body
    expect(formsForChat(body)).toContain(LINE)
    // 더한 줄 말고는 그대로다
    expect(body.split('\n').filter((l) => l !== LINE).join('\n').trim()).toBe(before)
    // 양식이 아닌 글은 끝에 더하고, 제목이 없는 양식도 끝에 더한다
    expect(applyGuideEdits('A\n\n## B\nb\n', [{ old: '', new: 'X' }]).body).toBe('A\n\n## B\nb\nX\n')
    expect(applyGuideEdits('A\n', [{ old: '', new: 'X' }], undefined, 'app:forms').body).toBe('A\nX\n')
  })

  it('같은 글의 새 제안은 답하지 않은 옛 카드를 대신하고, 다른 글과 다른 대화의 카드는 그대로 둔다 (피드백 12/29 17:35)', async () => {
    const s = await setup(), add = (new_: string, file = 'AGENTS.md') => s.propose({ chat: s.chat, file, edits: [{ old: '', new: new_ }] })
    const second = (await s.app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: s.rid, text: '둘째', scope: { kind: 'project' } } })).json().chat.id as string
    await s.propose({ chat: second, file: 'AGENTS.md', edits: [{ old: '', new: '- 다른 대화.' }] })
    const one = (await add('- 하나.')).json(), rule = (await add('- 규칙.', 'workbench/rules/notation.md')).json()
    expect(one).not.toHaveProperty('replaced'); expect(rule).not.toHaveProperty('replaced')
    // 열 수 없는 제안은 옛 카드를 닫지 않고, 똑같은 제안은 그 카드를 그대로 쓴다
    expect((await s.propose({ chat: s.chat, file: 'AGENTS.md', edits: [{ old: '없는 글', new: 'x' }] })).statusCode).toBe(400)
    expect((await add('- 하나.')).json()).toEqual(one)
    const two = (await add('- 둘.')).json()
    expect(two.replaced).toBe(true)
    expect((await s.cards(s.chat)).map((c) => [c.id, c.answer])).toEqual([[one.card, 'withdrawn'], [rule.card, undefined], [two.card, undefined]])
    expect((await s.cards(second)).map((c) => c.answer)).toEqual([undefined])
    expect((await s.answer(s.chat, one.card, 'approve')).statusCode).toBe(409)
    expect(fs.readFileSync(s.agents, 'utf8')).not.toContain('하나')
    // 사용자가 답한 카드는 새 제안이 바꾸지 않는다
    await s.answer(s.chat, two.card, 'reject')
    expect((await add('- 셋.')).json()).not.toHaveProperty('replaced')
    expect((await s.cards(s.chat)).map((c) => c.answer)).toEqual(['withdrawn', undefined, 'rejected', undefined])
    // 에이전트는 도구의 답으로 이미 알아, 다음 말에 다시 알리지 않는다
    s.prompts.length = 0
    await s.say(s.chat, '이어서')
    expect(s.prompts[0]).toContain(two.card); expect(s.prompts[0]).not.toContain(one.card)
  })

  it('넣는 중인 카드는 닫지 않고, 기다리는 카드가 많아도 같은 글이면 바꾼다. 막히면 옛 카드가 남는다', () => {
    const c = { items: [] } as unknown as Stored, doc = { body: 'A\n', hash: 'h', locked: false }
    const open = (file: string, text: string, busy?: Set<string>) => openGuideCard(c, { file, edits: [{ old: '', new: text }] }, doc, undefined, [], busy)
    const cards = ['a', 'b', 'c', 'd', 'e'].map((f) => open(f, '1').card)
    expect(() => open('f', '1')).toThrow()
    expect(open('a', '2').replaced).toBe(true)
    expect(cards.map((x) => x.answer)).toEqual(['withdrawn', undefined, undefined, undefined, undefined])
    expect(() => open('b', '2', new Set([cards[1]!.id]))).toThrow()
    expect(cards[1]!.answer).toBeUndefined()
    cards[4]!.answer = 'rejected'
    expect(open('b', '2', new Set([cards[1]!.id])).replaced).toBe(false)
    expect(cards[1]!.answer).toBeUndefined()
  })

  it('에이전트는 새 카드가 옛 카드를 대신했다는 답을 그때만 받고, 고칠 곳을 새 카드에 모두 담으라는 안내를 받는다', async () => {
    const s = await setup(), [a, b] = InMemoryTransport.createLinkedPair(), client = new Client({ name: 'test', version: '0' })
    await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: injectFetch(s.app), chat: s.chat }).connect(a); await client.connect(b)
    const say = async (text: string) => JSON.stringify((await client.callTool({ name: 'guide_propose', arguments: { file: 'AGENTS.md', edits: [{ old: '', new: text }] } })).content)
    const OLD = 'It replaced your unanswered card for this file: changes that were only on that card are no longer proposed'
    const first = await say('- 하나.'), second = await say('- 둘.'), cards = await s.cards(s.chat)
    expect(first).toContain(`Card ${cards[0]!.id} is open`); expect(first).not.toContain(OLD)
    expect(second).toContain(`Card ${cards[1]!.id} is open`); expect(second).toContain(OLD)
    expect(await say('- 둘.')).not.toContain(OLD)
    expect((await client.listTools()).tools.find((x) => x.name === 'guide_propose')?.description).toContain('put every change that should still go in into the new one')
    await client.close()
  })

  it('도구는 연구 쓰기가 아니라서 묻지 않고 카드를 연다',() => expect(isResearchWrite('guide_propose')).toBe(false))
})
