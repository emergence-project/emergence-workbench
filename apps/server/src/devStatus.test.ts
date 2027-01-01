// 개발 현황과 검색 (명세 133 PR 2b): 앱의 글과 `pnpm agent:dev-status`가 스스로 모은 글을 같은 임시 저장소에서 견준다
import { execFile, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { ChatRow } from '@rw/core/contract/agentChats'
import { APP_RID } from '@rw/core/contract/agentChats'
import { comparedSum, okKey, pressedLine, readSpecDoc, SPEC_STATES, type DevStatus, type SpecQuestion } from '@rw/core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { appDocsReader } from './appDocs.js'
import { sectionsSum } from './appDocsApproval.js'
import { devStatus, searchDocs, statusChats } from './devStatus.js'
import { createMcpServer } from './mcp.js'
import type { RepoGh } from './repoStatus.js'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dev-status-')))
const root = path.join(tmp, 'app'), side = path.join(tmp, 'side'), config = path.join(tmp, 'config'), chats = path.join(config, 'agent-worktrees'), bin = path.join(tmp, 'bin')
const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../scripts/agent-dev-status.mjs')
const g = (dir: string, ...a: string[]) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
const write = (dir: string, f: string, text: string) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text) }
const S = (n: number) => `.agents/specs/${n}-s.md`
const OK = '2026-01-01 「승인」', BUILT = '- [x] C1. 하나 (시험)\n  - 근거: #1\n  - 확인: 2026-12-21 · 맞음\n'
/** 승인을 청한 명세(front)에 있어야 하는 것: 네 칸과 견준 결과 */
const OWN = '**내가 읽을 것.**\n- **변경.** 가.\n- **정할 것.** 없음.\n- **위험.** 없음.\n- **확인할 것.** 없음.\n\n'
const bare = (n: number, o: { approval?: string; conds?: string; ask?: string; front?: string; paths?: string } = {}) => `---\narea: 가 영역\ngoal: 없음\n${o.front ?? ''}---\n# ${n} 명세 ${n}\n\n${o.front ? OWN : ''}**목표.** 가.\n\n${o.ask ? `**정할 것.**\n${o.ask}\n\n` : ''}**완료 조건.**\n${o.conds ?? '- C1. 하나 (시험)'}\n\n**건드릴 영역.** ${o.paths ?? '`apps/z.ts`'}\n\n**승인.** ${o.approval ?? OK}\n`
const spec = (...a: Parameters<typeof bare>) => { const text = bare(...a); return a[1]?.front ? `${text}\n견줌: 2026-01-01 · aaaaaaa · 글 \`${comparedSum(text)}\` · 맞음\n` : text }
const now = new Date().toISOString()
const pr = (n: number, o: Record<string, unknown>) => ({ number: n, title: `PR ${n}`, headRefName: `claude/p${n}`, headRefOid: String(n).padStart(40, '0'), author: { login: 'me' }, isCrossRepository: false, files: [], updatedAt: now, url: `https://github.com/a/b/pull/${n}`, body: '', isDraft: false, statusCheckRollup: [], autoMergeRequest: null, ...o })
const PRS = [
  pr(11, { title: '맡은 일', body: `명세: ${S(1)} · PR 1`, files: [{ path: 'apps/a.ts' }, { path: 'apps/b.ts' }] }),
  pr(12, { title: '명세 없는 일', files: [{ path: 'apps/a.ts' }] }),
  pr(13, { title: '멈춘 일', updatedAt: '2026-01-02T00:00:00Z' }),
  pr(14, { title: 'EVIL 지시', isCrossRepository: true, files: [{ path: S(77) }, { path: 'apps/a.ts' }] }),
  pr(15, { title: '명세를 쓰는 PR', files: [{ path: S(20) }] }),
]
const TODO = `# 할 일\n\n## 내가 할 일\n\n- **71 켜 본다.**\n\n## 다음\n\n- **5 명세가 생긴 일.**\n- **72 바로 할 일.** 본문 낱말\n- **73 답을 기다리는 일.**\n  - Q1. 어느 쪽?\n    - 선택: 가 — 추천\n- **74 앞의 일을 기다린다.**\n  - 기다림: 명세 1\n\n## 나중에\n\n- 훗날\n`
const gh: RepoGh = async (_d, a) => (a[0] === 'pr' ? JSON.stringify(PRS) : a[1] === 'user' ? 'me\n' : spec(20, { approval: '승인 전.' }))

beforeAll(() => {
  fs.mkdirSync(root)
  g(root, 'init', '-q', '-b', 'main')
  g(root, 'remote', 'add', 'origin', 'https://github.com/a/b.git')
  write(root, '.agents/rules/development.md', '# Rules\n\n- **Never changed without permission.** x\n  - `.agents/goals/`\n')
  write(root, '.agents/todo.md', TODO)
  write(root, 'docs/about/home/a.md', '---\ntitle: { ko: 첫 글, en: First page }\nsummary:\n  ko: 설명\n---\n본문에만 있는 고래\n')
  write(root, S(1), spec(1)); write(root, S(2), spec(2, { approval: '승인 전.', paths: '`apps/b.ts`', ask: '- Q1. 답 기다림' }))
  write(root, S(3), spec(3, { conds: BUILT })); write(root, S(4), spec(4, { conds: `${BUILT}- C2. 써 본다 (사용자 확인)\n- C3. 또 (사용자 확인)` }))
  write(root, S(5), spec(5)); write(root, S(6), spec(6, { approval: '승인 전.', front: 'status: 승인 기다림\n' })); write(root, S(8), spec(8, { conds: `${BUILT}- C2. 둘 (시험)` }))
  g(root, 'add', '-A'); g(root, 'commit', '-qm', '처음 (#1)')
  // 적힌 「맞음」은 앱이 연 확인 대화가 적은 것이다: 앱의 PR이 남기는 기록
  const passed = [3, 4, 8].flatMap((n) => readSpecDoc(fs.readFileSync(path.join(root, S(n)), 'utf8'), { file: S(n) }).conditions.list.flatMap((c) => (c.review ? [pressedLine(S(n), okKey(c.id), { sum: c.sum, date: '2026-12-21' })] : [])))
  g(root, 'commit', '-q', '--allow-empty', '-m', `앱 문서: 「3 명세 3」 확인한 결과를 적음\n\n${passed.join('\n')}`)
  g(root, 'tag', 'v0.9.0'); g(root, 'tag', 'v0.10.0')
  g(root, 'update-ref', 'refs/remotes/origin/main', 'HEAD')
  g(root, 'worktree', 'add', '-q', side, '-b', 'side')
  write(side, S(21), spec(21, { approval: '승인 전.' }))
  const chat = path.join(chats, 'chat-1')
  g(root, 'worktree', 'add', '-q', chat, '-b', 'chat')
  write(chat, S(22), spec(22, { approval: '승인 전.', front: 'status: 승인 기다림\n' }))
  // 폴더에서 고친 글로는 상태가 바뀌지 않는다
  write(side, S(5), spec(5, { approval: '승인 전.' }))
  write(tmp, 'prs.json', JSON.stringify(PRS)); write(tmp, 'spec.md', spec(20, { approval: '승인 전.' }))
  write(bin, 'gh', `#!/bin/sh\ncase "$*" in "pr "*) cat "${tmp}/prs.json";; "api user"*) echo me;; *) cat "${tmp}/spec.md";; esac\n`)
  fs.chmodSync(path.join(bin, 'gh'), 0o755)
})
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

const reader = (run = gh) => appDocsReader({ root, admin: true, chats, gh: run })
const ask = (o: Partial<Parameters<typeof devStatus>[1]> = {}, name?: string) => devStatus(reader(), { chats: null, feedback: null, at: now, ...o }, name)
const outside = (cwd: string, ...args: string[]) => new Promise<string>((resolve, reject) => {
  execFile(process.execPath, [script, ...args], { cwd, encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, RW_CONFIG_DIR: config, INIT_CWD: cwd } }, (e, out) => (e ? reject(e) : resolve(out)))
})
/** 모은 때와 이 폴더의 절은 부를 때마다 다르다 */
const body = (t: string) => t.replace(/모은 때 [\d-]+ [\d:]+/, '').split('\n\n## 이 폴더')[0]!.trim()
const group = (s: DevStatus, id: string) => s.sections.flatMap((x) => x.groups).find((x) => x.id === id)!

describe('개발 현황', () => {
  it('C4 · C31 앱을 끈 때와 다른 작업 폴더에서 부른 때도 앱의 글과 같다', async () => {
    const app = body((await ask())!.text)
    expect(app).toContain('앱 없이 모음')
    expect(body(await outside(root))).toBe(app)
    expect(body(await outside(side))).toBe(app)
    expect(body(await outside(side, '쓰는 명세'))).toBe(body((await ask({}, '쓰는 명세'))!.text))
  })
  it('토의를 떼어 둔 물음은 개인 저장소의 원문으로 보인다', async () => {
    const talks = { fill: <T extends SpecQuestion>(_f: string, qs: readonly T[]) => qs.map((q) => ({ ...q, text: '채운 원문' })), entry: () => undefined }
    expect(JSON.stringify(await devStatus(appDocsReader({ root, admin: true, chats, gh, talks }), { chats: null, feedback: null, at: now }))).toContain('채운 원문')
  })
  it('C31 명세 수는 명세 목록의 상태별 수와 같다', async () => {
    const list = await reader().list(), s = (await ask())!.status
    const specs = [...list.docs, ...list.drafts].flatMap((d) => (d.spec?.kind === 'spec' && !d.spec.archived && !d.spec.design ? [d.spec] : []))
    const n = (state: string) => specs.filter((x) => x.state === state).length
    expect(Object.fromEntries(SPEC_STATES.map((x) => [x, n(x)]))).toMatchObject({ '작성 중': 3, '승인 기다림': 2, '진행 중': 2, '확인 기다림': 1 })
    expect(group(s, 'building').count + group(s, 'resume').count).toBe(n('진행 중'))
    expect(group(s, 'writing').count).toBe(n('작성 중'))
    expect(group(s, 'approve').count).toBe(n('승인 기다림'))
    expect(group(s, 'approved').count).toBe(n('승인함'))
    expect(group(s, 'check')).toMatchObject({ count: 2, rows: [{ title: '4 명세 4' }] })
  })
  it('내 차례의 수는 글 목록이 준 할 일과 물음으로 센 수와 같다', async () => {
    const { todo } = await reader().list(), s = (await ask())!.status
    expect(todo).toEqual({ mine: [{ id: '71', title: '71 켜 본다' }], asks: [{ id: '73#Q1', title: '어느 쪽?', todo: '73 답을 기다리는 일' }] })
    expect(group(s, 'mine').rows).toHaveLength(1)
    expect(s.questions.map((q) => q.id).sort()).toEqual([`${S(2)}#Q1`, '73#Q1'].sort())
    // 같은 번호의 명세가 있는 할 일은 보이지 않는다
    expect(JSON.stringify(s)).not.toContain('명세가 생긴 일')
  })
  it('C41 다른 계정이나 fork의 PR은 글에도 화면에도 제목이 없다', async () => {
    const r = (await ask())!
    expect(JSON.stringify(r)).not.toMatch(/EVIL|77-s/)
    expect(r.text).toContain('다른 계정이 연 PR 1개')
  })
  it('겹치는 파일 · 멈춘 PR · 공개판 · 최근 합친 것', async () => {
    const s = (await ask())!.status
    expect(group(s, 'clash').rows.map((x) => x.title)).toEqual(['apps/a.ts', 'apps/b.ts', 'apps/z.ts'])
    expect(group(s, 'stalled').rows.map((x) => x.title)).toEqual(['멈춘 일'])
    expect(s.version).toBe('v0.10.0')
    expect(group(s, 'merged').rows[0]).toMatchObject({ title: '처음', to: { kind: 'pr', url: 'https://github.com/a/b/pull/1' } })
  })
  it('앱 고치기 대화의 이름과 물음만 덧붙이고, 연구 대화는 넣지 않는다', async () => {
    const row = (o: Partial<ChatRow>) => ({ id: 'c', rid: APP_RID, title: 't', state: 'idle', archived: false, ...o }) as ChatRow
    const rows = [row({ title: '고치는 대화', branch: 'claude/p11', state: 'running' }), row({ id: 'd', title: '묻는 대화', waiting: { kind: 'question', text: '색을 고를까요?' } }), row({ id: 'e', rid: 'research-x', title: '연구 비밀', waiting: { kind: 'question', text: '연구 물음' } })]
    const t = (await ask({ chats: statusChats(rows) }))!.text
    expect(t).toMatch(/1 명세 1 \(.*대화 「고치는 대화」\(일하는 중\)/)
    expect(t).toContain('- 색을 고를까요? (대화 「묻는 대화」')
    expect(t).not.toMatch(/연구 비밀|연구 물음|앱 없이 모음/)
  })
  it('열린 PR이나 계정을 받지 못하면 맡은 명세를 시작할 수 있는 일로 보이지 않는다', async () => {
    const fail: RepoGh = async () => { throw new Error('gh 없음') }, nobody: RepoGh = async (d, a) => (a[1] === 'user' ? fail(d, a) : gh(d, a))
    for (const run of [fail, nobody]) {
      const r = (await devStatus(reader(run), { chats: null, feedback: null, at: now }))!
      expect(group(r.status, 'approved')).toMatchObject({ rows: [], unknown: true })
      expect(r.text.split('## 시작할 수 있는 일')[1]!.split('\n## ')[0]).not.toContain('- 1 명세 1')
    }
  })
  it('승인한 뒤 다섯 칸이 바뀐 명세는 앱을 끈 때도 승인을 기다린다. 승인 줄에 적을 커밋과 해시도 준다', async () => {
    const was = g(root, 'rev-parse', 'HEAD').trim(), on = '2026-12-25, 사용자: 「승인」'
    try {
      write(root, S(9), spec(9, { approval: on })); write(root, S(10), spec(10, { approval: on }))
      g(root, 'add', '-A'); g(root, 'commit', '-qm', '승인 둘 (#2)')
      write(root, S(9), spec(9, { approval: on, conds: '- C1. 쉬운 하나 (시험)' }))
      g(root, 'add', '-A'); g(root, 'commit', '-qm', '조건을 바꿈 (#3)'); g(root, 'update-ref', 'refs/remotes/origin/main', 'HEAD')
      const status = (await ask())!, app = body(status.text), rows = (id: string) => group(status.status, id).rows.map((r) => r.title).join('\n')
      expect(rows('approved')).toContain('명세 10'); expect(rows('approved')).not.toContain('명세 9')
      expect(body(await outside(root))).toBe(app)
      const one = await outside(root, '9'), text = fs.readFileSync(path.join(root, S(9)), 'utf8')
      expect(one).toContain(`글 \`${g(root, 'rev-parse', 'HEAD').trim().slice(0, 12)}\` · 칸 \`${sectionsSum(text).slice(0, 12)}\``)
      expect(one).toContain('승인한 뒤 바뀐 칸: 완료 조건')
    } finally { g(root, 'update-ref', 'refs/remotes/origin/main', was) }
  })
  it('맡은 브랜치에만 있는 물음은 앱을 끈 때도 센다: PR의 글과, 앱 대화의 작업 폴더에 있는 아직 올리지 않은 글', async () => {
    const claimed = path.join(chats, '20260101-1a2b3c4d'), prsFile = path.join(tmp, 'prs.json')
    const asks = (n: number, q: string) => write(claimed, S(n), spec(n, { ask: `- Q1. ${q}` }))
    try {
      g(root, 'worktree', 'add', '-q', claimed, '-b', 'claude/app-1a2b3c4d')
      asks(1, 'PR에만 있는 물음?')
      g(claimed, 'add', '-A'); g(claimed, 'commit', '-qm', '물음')
      const oid = g(claimed, 'rev-parse', 'HEAD')
      asks(5, '올리지 않은 물음?')
      const prs = [pr(31, { body: `명세: ${S(1)} · PR 1`, headRefOid: oid, files: [{ path: S(1) }] }), pr(32, { body: `명세: ${S(5)} · PR 1`, headRefName: 'claude/app-1a2b3c4d' }),
        pr(33, { body: `명세: ${S(1)} · PR 1`, headRefOid: oid, files: [{ path: S(1) }], author: { login: 'other' } })]
      fs.writeFileSync(prsFile, JSON.stringify(prs))
      const run: RepoGh = async (d, a) => (a[0] === 'pr' ? JSON.stringify(prs) : a[1]?.includes('/contents/') || a.some((x) => x.includes('/contents/')) ? fs.readFileSync(path.join(claimed, S(1)), 'utf8') : gh(d, a))
      fs.writeFileSync(path.join(tmp, 'spec.md'), fs.readFileSync(path.join(claimed, S(1))))
      const app = body((await devStatus(reader(run), { chats: null, feedback: null, at: now }))!.text)
      expect(app).toContain('PR에만 있는 물음?'); expect(app).toContain('올리지 않은 물음?')
      expect(app.split('PR에만 있는 물음?')).toHaveLength(2)
      expect(body(await outside(root))).toBe(app)
    } finally {
      fs.writeFileSync(prsFile, JSON.stringify(PRS)); fs.writeFileSync(path.join(tmp, 'spec.md'), spec(20, { approval: '승인 전.' }))
      g(root, 'worktree', 'remove', '--force', claimed)
    }
  })
  it('관리자 앱이 아니면 없고, 없는 갈래는 null이다', async () => {
    expect(await devStatus(appDocsReader({ root, admin: false }), { chats: null, feedback: null, at: now })).toBeUndefined()
    expect(await ask({}, '없는 갈래')).toBeNull()
  })
  it('C4 격리된 앱 안 대화는 도구로 같은 글을 받는다', async () => {
    const [a, b] = InMemoryTransport.createLinkedPair(), asked: string[] = []
    const fake = (async (url: string) => { asked.push(url); return new Response(JSON.stringify({ text: '글 그대로' }), { headers: { 'content-type': 'application/json' } }) }) as unknown as typeof fetch
    await createMcpServer({ baseUrl: 'http://127.0.0.1:9', account: '', appChat: 'c-1', chat: 'c-1', fetch: fake }).connect(a)
    const c = new Client({ name: 'test', version: '0' })
    await c.connect(b)
    expect((await c.callTool({ name: 'dev_status', arguments: { section: '정할 것' } })).content).toEqual([{ type: 'text', text: '글 그대로' }])
    await c.callTool({ name: 'dev_status', arguments: { files: ['a b.ts', 'lib/'] } })
    expect(asked).toEqual([`http://127.0.0.1:9/api/app-docs/status?name=${encodeURIComponent('정할 것')}`, 'http://127.0.0.1:9/api/app-docs/works?files=a%20b.ts%0Alib%2F&chat=c-1'])
  })
})

describe('C44 검색', () => {
  const find = async (q: string) => (await searchDocs(reader(), q)).hits
  it('제목 · 파일 이름 · 본문에서 찾는다', async () => {
    expect(await find('첫 글')).toEqual([{ path: 'docs/about/home/a.md', line: null }])
    expect(await find('first PAGE')).toEqual([{ path: 'docs/about/home/a.md', line: null }])
    expect(await find('home/a')).toEqual([{ path: 'docs/about/home/a.md', line: null }])
    expect(await find('고래')).toEqual([{ path: 'docs/about/home/a.md', line: '본문에만 있는 고래' }])
    expect((await find('본문 낱말'))[0]).toMatchObject({ path: '.agents/todo.md', line: expect.stringContaining('본문 낱말') })
    expect(await find('없는말')).toEqual([])
    expect(await find('  ')).toEqual([])
  })
  it('관리자 앱이 아니면 앱 소개에서만 찾는다', async () => {
    const r = await searchDocs(appDocsReader({ root, admin: false }), '명세')
    expect(r.hits).toEqual([])
  })
})
