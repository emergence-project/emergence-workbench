// PR 댓글 (pr_comment, prComment.ts): 어느 권한에서나 사용자만 답하는 카드로 전문을 보이고, 카드에서 본 그 글만 한 번 올린다
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { DEFAULT_AGENT_SETTINGS, prCommentParts } from '@rw/core'
import type { Chat } from '@rw/core/contract/agentChats'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CentralChats } from './agentCentral.js'
import type { AgentRunner, RunEvent } from './agentChats.js'
import { judge, type PolicyCtx } from './agentPolicy.js'
import { sampleAppWork } from './appWorktree.js'
import { criticalCard, heavyOf } from './critical.js'
import { createMcpServer } from './mcp.js'
import type { ClosePr } from './prClose.js'
import { allowComment, commentAsk, commentFacts, commentNow, ghCommentPrs, type CommentMarks, type CommentPrs } from './prComment.js'

const TOOL = 'mcp__workbench__pr_comment'
const BODY = '읽었습니다.\n\n1. 동의합니다.\n2. 시험이 더 필요합니다.'
const pr = (o: Partial<ClosePr> = {}): ClosePr => ({ number: 3, title: '초안', url: `https://example.org/${o.number ?? 3}`, state: 'OPEN', head: 'a'.repeat(40), fork: false, ...o })
/** GitHub 대신. fail = 올리기가 실패한다(refused = GitHub이 거절, lost = 올라간 뒤 답만 잃는다) */
function fakePrs(list = [pr()], fail?: 'refused' | 'lost') {
  const posted: { number: number; body: string }[] = []
  const prs: CommentPrs = {
    async read(n) { const p = list.find((x) => x.number === n); if (!p) throw new Error('not found'); return p },
    async post(url, body) {
      if (fail === 'refused') throw Object.assign(new Error('gh failed'), { stderr: 'gh: Conversation is locked (HTTP 403)' })
      posted.push({ number: Number(url.split('/').at(-1)), body }); if (fail) throw new Error('gh failed'); return `${url}#c${posted.length}`
    },  }
  return { prs, posted }
}

describe('카드', () => {
  it('받는 PR과 댓글 전문을 보이고, 「늘」이 없는 외부 카드다. 문장을 치는 무거운 카드가 아니다', async () => {
    const long = Array.from({ length: 200 }, (_, i) => `줄 ${i}`).join('\n')
    const v = commentAsk(await commentFacts({}, fakePrs([pr({ state: 'MERGED', fork: true })]).prs, { number: 3, body: long }))
    expect(v).toMatchObject({ kind: 'ask', once: true, critical: 'outside' })
    expect(prCommentParts(v.summary)).toEqual({ to: '#3 초안 (합쳐짐 · 바깥 사람이 연 PR)', body: long })
    const card = { tool: 'pr_comment', summary: v.summary, once: true, critical: v.critical }
    expect(heavyOf(card)).toBeUndefined()
    expect(criticalCard(card, '_app')?.ko).toBe('PR 댓글')
  })
  it('제목의 줄바꿈은 편다: 제목이 댓글인 척하지 못한다', async () => {
    const v = commentAsk(await commentFacts({}, fakePrs([pr({ title: 'a\n\n\u202E가짜\u200B 댓글' })]).prs, { number: 3, body: BODY }))
    expect(prCommentParts(v.summary)).toEqual({ to: '#3 a 가짜 댓글 (열림)', body: BODY })
  })
  it('열쇠 · 이메일 · 이 컴퓨터의 경로 · 보이지 않는 글자가 든 글은 카드 없이 거절한다', async () => {
    const no = (body: string) => expect(commentFacts({}, fakePrs().prs, { number: 3, body }), body).rejects
    await no(`열쇠 ghp_${'a1'.repeat(15)}`).toThrow(/열쇠/)
    await no('someone@example.com 에게').toThrow(/이메일/)
    for (const x of ['/Users/someone/x.md', 'a_/Users/someone', '/Volumes/disk/x', '/private/tmp/x', '로그는 `/tmp/x.log`', 'file:///tmp/x', '(/home/someone/x)', '`~/notes/a.md`', 'C:\\Users\\me\\a']) await no(x).toThrow(/경로/)
    for (const x of ['a\u200Bb', 'a\u202Eb', 'a\u0007b', 'a\u{E0041}b', 'a\u3164b',
      // 이모지 밖의 꼴 고름 · 이음, 비공개 · 미정 · 짝 잃은 글자, 여느 빈칸이 아닌 빈칸: 자료를 숨겨 실을 수 있다 (독립 검토)
      '좋습니다\uFE00\uFE01\uFE0F', 'a\u{E0100}b', 'a\u200Db', '👍\uFE0F\uFE0F', '👍\u200D', 'a\u034Fb', 'a\u180Bb', 'a\uFFF9b', 'a\u2800b', 'a\uE000b', 'a\uFFFFb', 'a\uD800b', 'a\u00A0b', 'a\u3000b', 'a\u2028b', 'a\uFFFCb', 'a\u{1D159}b', 'a\u{1FAFF}\u{1FFFD}b']) await no(x).toThrow(/보이지 않는/)
    await no(' ').toThrow(/필요합니다/)
    await no('가'.repeat(10_001)).toThrow(/필요합니다/)
  })
  it('저장소 안의 경로 · 주소 · 이모지 · 멘션은 된다. 줄바꿈 꼴은 하나로 맞춘다', async () => {
    for (const body of ['apps/server/src/a.ts의 /api/home/x', 'GET /users/someone', 'https://example.org/Users/a', 'https://example.org/tmp/a', 'https://example.org:8080/a/tmp/b', './tmp/a · apps/web/tmp/a · /tmp', '👩‍💻 ❤️ 👍🏽 🇰🇷 1️⃣ ✅ 좋습니다 `@reviewer`', '열 ~ 스물', '표\n|\ta |\n\n    코드 → ×²']) expect((await commentFacts({}, fakePrs().prs, { number: 3, body })).body).toBe(body)
    expect((await commentFacts({}, fakePrs().prs, { number: 3, body: 'a \t\r\nb\n' })).body).toBe('a\nb')
  })
  it('읽지 못한 PR과 댓글을 달 수 없는 대화는 까닭을 알린다', async () => {
    await expect(commentFacts({}, fakePrs().prs, { number: 9, body: BODY })).rejects.toThrow(/읽지 못했습니다/)
    await expect(commentFacts({}, undefined, { number: 3, body: BODY })).rejects.toThrow(/달 수 없습니다/)
  })
})

describe('올리기', () => {
  const allowed = async (prs: CommentPrs): Promise<CommentMarks> => {
    const c: CommentMarks = {}
    allowComment(c, await commentFacts(c, prs, { number: 3, body: BODY }))
    return c
  }
  it('카드에서 본 글을 그대로 한 번만 올린다', async () => {
    const { prs, posted } = fakePrs(), c = await allowed(prs)
    expect(await commentNow(c, prs, { number: 3, body: BODY })).toEqual({ number: 3, url: 'https://example.org/3#c1' })
    await expect(commentNow(c, prs, { number: 3, body: BODY })).rejects.toThrow(/허락한 댓글만/)
    expect(posted).toEqual([{ number: 3, body: BODY }])
  })
  it('허락 뒤에 글이나 번호를 바꾸면 올리지 않는다. 새 카드를 띄우면 앞 허락은 버린다', async () => {
    const { prs, posted } = fakePrs([pr(), pr({ number: 4 })]), c = await allowed(prs)
    for (const b of [{ number: 3, body: `${BODY}!` }, { number: 4, body: BODY }]) await expect(commentNow(c, prs, b)).rejects.toThrow(/허락한 댓글만/)
    await expect(commentNow(c, undefined, { number: 3, body: BODY })).rejects.toThrow(/허락한 댓글만/)
    await commentFacts(c, prs, { number: 3, body: '다른 글' })
    await expect(commentNow(c, prs, { number: 3, body: BODY })).rejects.toThrow(/허락한 댓글만/)
    expect(posted).toEqual([])
  })
  it('GitHub이 거절하면 그 까닭을, 답을 잃었으면 올렸다고 짐작하지 않고 먼저 확인하라고 알린다. 허락은 어느 쪽이든 다시 쓰지 않는다', async () => {
    for (const [fail, say] of [['refused', /받지 않았습니다.*HTTP 403/], ['lost', /확인하지 못했습니다.*먼저 확인/]] as const) {
      const { prs } = fakePrs([pr()], fail), c = await allowed(prs)
      await expect(commentNow(c, prs, { number: 3, body: BODY })).rejects.toThrow(say)
      await expect(commentNow(c, prs, { number: 3, body: BODY })).rejects.toThrow(/허락한 댓글만/)
    }
  })
  it('허락하고 10분이 지나도록 올리지 못했으면 다시 묻는다', async () => {
    const { prs, posted } = fakePrs(), c = await allowed(prs)
    c.commentOk![0]!.at -= 11 * 60_000
    await expect(commentNow(c, prs, { number: 3, body: BODY })).rejects.toThrow(/허락한 댓글만/)
    expect(posted).toEqual([])
  })
  it('gh 인자: 글은 -f로 그대로 간다 (@로 시작해도 파일로 읽지 않는다)', async () => {
    const calls: string[][] = []
    const gh = ghCommentPrs('/repo', async (_dir, args) => { calls.push(args); return 'https://example.org/c\n' })
    expect(await gh.post('https://github.com/example/app/pull/3', '@file')).toBe('https://example.org/c')
    expect(calls[0]).toEqual(['api', '-X', 'POST', 'repos/example/app/issues/3/comments', '-f', 'body=@file', '--jq', '.html_url'])
    for (const url of ['https://github.com/example/app/issues/3', 'https://github.com/../x/pull/3/../../y', 'https://example.org/a/b/pull/3']) await expect(gh.post(url, 'x')).rejects.toThrow(/not a pull request/)
    expect(calls).toHaveLength(1)
  })
})

describe('판정과 도구', () => {
  const base: PolicyCtx = { rid: '_central', write: 'read', mode: 'auto', planOk: false, scope: { kind: 'all' }, repo: '/w/app', readable: [], claimedBy: () => undefined }
  const app: PolicyCtx = { ...base, rid: '_app', write: 'notes', scope: { kind: 'app' } }
  const prComment = () => ({ pr: pr(), body: BODY }), input = { number: 3, body: BODY }
  it('중앙과 앱 고치기: 「자동」이어도 묻는다. 프로젝트 · 읽기만 · 계획 승인 전은 막는다', () => {
    for (const ctx of [base, app]) for (const mode of ['auto', 'edit', 'ask'] as const) expect(judge({ ...ctx, mode, prComment }, TOOL, input), `${ctx.rid} ${mode}`).toMatchObject({ kind: 'ask', once: true })
    expect(judge({ ...base, rid: 'p', write: 'notes' }, TOOL, input).kind).toBe('deny')
    for (const o of [{}, { write: 'read' as const, prComment }, { mode: 'plan' as const, prComment }]) expect(judge({ ...app, ...o }, TOOL, input).kind).toBe('deny')
  })
  it('앱 고치기 대화와 중앙에만 있고, 저마다 자기 길을 부른다', async () => {
    const use = async (o: Parameters<typeof createMcpServer>[0]) => {
      const urls: string[] = []
      const f: typeof fetch = async (to) => { urls.push(new URL(String(to)).pathname); return new Response(JSON.stringify({ number: 3, url: 'https://example.org/c' }), { status: 200, headers: { 'content-type': 'application/json' } }) }
      const [a, b] = InMemoryTransport.createLinkedPair()
      await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: f, ...o }).connect(a)
      const c = new Client({ name: 'test', version: '0' })
      await c.connect(b)
      if (!(await c.listTools()).tools.some((x) => x.name === 'pr_comment')) return null
      const out = JSON.stringify(await c.callTool({ name: 'pr_comment', arguments: input }))
      expect(out).toContain('https://example.org/c')
      return urls
    }
    expect(await use({ appChat: 'c-1' })).toEqual(['/api/agent-chats/c-1/pr-comment'])
    expect(await use({ central: true })).toEqual(['/api/agent-central/pr-comment'])
    for (const o of [{ chat: 'c-1' }, { outside: true }]) expect(await use(o)).toBeNull()
  })
})

describe('대화에서', () => {
  const dirs: string[] = []
  afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })
  const make = async () => {
    const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-pr-comment-')); dirs.push(dir)
    const f = fakePrs(), input = { number: 3, body: BODY }
    const fake: AgentRunner = async function* (run): AsyncIterable<RunEvent> {
      yield { type: 'session', id: 's' }
      if (run.prompt.includes('[say]')) { const d = await run.canUseTool(TOOL, input); yield { type: 'text', text: d.allow ? 'allowed' : 'declined' } } else yield { type: 'text', text: '네' }
      yield { type: 'result', ok: true }
    }
    const chats = new CentralChats({ dir: path.join(dir, 'chats'), runner: fake, limit: 5, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, app: sampleAppWork(path.join(dir, 'wt')), apps: { other: sampleAppWork(path.join(dir, 'other')) }, settings: () => DEFAULT_AGENT_SETTINGS })
    chats.commentPrs = f.prs
    chats.memory = async () => ({ free: 0.9, total: 32 * 1024 ** 3 })
    const central = chats.talk('시작')
    const idle = (id: string) => vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
    await idle(central.id)
    const ask = async (id: string) => {
      chats.send(id, { text: '[say]' })
      await vi.waitFor(() => expect(chats.get(id).state).toBe('waiting'))
      const a = chats.get(id).items.filter((i): i is Extract<Chat['items'][number], { kind: 'ask' }> => i.kind === 'ask' && !i.answer).at(-1)
      if (!a) throw new Error('no card')
      return a
    }
    return { ...f, chats, central, idle, ask, input }
  }
  it('앱 고치기 대화: 중앙은 대신 답하지 못하고, 거절하면 올라가지 않고, 「늘」로 답해도 한 번만 올라간다', async () => {
    const { chats, idle, ask, posted, input } = await make()
    const kid = await chats.openKid({ role: 'app', title: '논의', task: '논의해' })
    await idle(kid.id)
    const a = await ask(kid.id)
    expect(a).toMatchObject({ tool: 'pr_comment', once: true, critical: 'outside' })
    expect(a.heavy).toBeUndefined()
    expect(() => chats.answerKid({ id: kid.id, ask: a.id, answer: 'allow' })).toThrow(/PR 댓글/)
    chats.answer(kid.id, a.id, 'deny'); await idle(kid.id)
    await expect(chats.prComment(kid.id, input)).rejects.toThrow(/허락한 댓글만/)
    // 전문을 보이지 않는 옛 화면의 허락은 받지 않고, 카드는 그대로 남는다
    const b = await ask(kid.id)
    for (const seen of [undefined, '줄인 글']) expect(() => chats.answer(kid.id, b.id, 'allow', { seen })).toThrow(/새로 고친 뒤/)
    chats.answer(kid.id, b.id, 'always', { seen: BODY }); await idle(kid.id)
    await chats.prComment(kid.id, input)
    await expect(chats.prComment(kid.id, input)).rejects.toThrow(/허락한 댓글만/)
    expect(posted).toHaveLength(1)
    await ask(kid.id) // 다시 묻는다
    chats.stopAll()
  })
  it('중앙 대화의 허락은 그 대화의 댓글에만 쓰이고, 다른 앱을 고치는 대화는 카드 없이 막는다', async () => {
    const { chats, central, idle, ask, posted, input } = await make()
    chats.answer(central.id, (await ask(central.id)).id, 'allow', { seen: BODY }); await idle(central.id)
    const kid = await chats.openKid({ role: 'app', title: '논의', task: '논의해' })
    await idle(kid.id)
    await expect(chats.prComment(kid.id, input)).rejects.toThrow(/허락한 댓글만/)
    await chats.prCommentCentral(input)
    expect(posted).toHaveLength(1)
    Object.assign((chats as unknown as { chats: Map<string, Chat> }).chats.get(kid.id)!, { scope: { kind: 'app', app: 'other' } })
    chats.send(kid.id, { text: '[say]' })
    await vi.waitFor(() => expect(chats.get(kid.id).items.some((i) => i.kind === 'blocked' && i.tool === 'pr_comment')).toBe(true))
    expect(chats.get(kid.id).items.some((i) => i.kind === 'ask')).toBe(false)
    chats.stopAll()
  })
})
