// 앱 문서의 고치기 시험이 쓰는 임시 저장소와 가짜 GitHub (명세 133 PR 5): origin은 이 컴퓨터의 빈 저장소이고, gh는 그 저장소의 브랜치로 PR을 흉내 낸다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { comparedSum, DOC_PR, okKey, pressedLine, protectedPaths, readSpecDoc, TODO_FILE } from '@rw/core'
import type { NewChatBody } from '@rw/core/contract/agentChats'
import type { SpecClaim } from '@rw/core/contract/appSpecs'
import { appDocsReader, type PendingDocs } from './appDocs.js'
import { sha256 } from './appDocsApproval.js'
import { appDocsChecker } from './appDocsCheck.js'
import { appDocsWriter, type AppDocsWriter, type DocChat, type DocChats } from './appDocsWrite.js'
import { appWorktrees, THIS_APP } from './appWorktree.js'
import type { OneComputer } from './oneComputer.js'
import { specTalks } from './specTalks.js'

export const DAY = '2026-12-25', SPEC = '.agents/specs/5-main.md', GOAL = '.agents/goals/2026-12-24-vision.md', RULES = '.agents/rules/development.md', TODO = TODO_FILE
const g = (dir: string, ...a: string[]) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
const put = (dir: string, f: string, text: string) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text) }

export const specText = (approval = '승인 전.', o: { status?: string; compare?: string } = {}) => `---
area: [가 영역]
goal: 없음
${o.status ?? 'status: 승인 기다림'}
---
# 5 보기 명세

**내가 읽을 것.**
- **변경.** 하나를 바꾼다.
- **정할 것.** 아래 물음.
- **위험.** 없음.
- **확인할 것.** 그림.

**목표.** 첫 문장이다.

**완료 조건.**
- C1. 하나 (시험)

**정할 것.**
- Q1. 무엇으로 할까요?
  - 선택: 가 — 하나

**방법.** 차례대로 한다.

**건드릴 영역.** \`apps/server/src/highRisk.ts\`, \`AGENTS.md\`, \`apps/web/src/main.tsx\`

**승인.**

${approval}
${o.compare ? `\n${o.compare}\n` : ''}`

const TABS = `tabs:
  - { id: goals, folder: .agents/goals }
  - { id: decisions, file: .agents/decisions.md }
  - { id: guides, groups: [ { items: [ AGENTS.md, { folder: .agents/rules } ] } ] }
  - { id: specs, folder: .agents/specs }
  - { id: notes, folder: .agents/notes }
`
export const COMPARED = `견줌: 2026-12-24 · ${'b'.repeat(40)} · 글 \`${comparedSum(specText())}\` · 맞음`

interface FakePr { number: number; branch: string; title: string; body: string; state: 'open' | 'merged' | 'closed'; sha?: string; /** 연 때와, 다를 때만 마지막으로 고친 때 (시험의 시계) */ at?: string; touched?: string }
export function fixture(files: Record<string, string> = {}) {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'docs-write-')))
  const origin = path.join(tmp, 'origin.git'), root = path.join(tmp, 'app'), other = path.join(tmp, 'other'), config = path.join(tmp, 'config'), base = path.join(config, 'agent-worktrees')
  fs.mkdirSync(root)
  g(tmp, 'init', '-q', '--bare', '-b', 'main', origin)
  g(root, 'init', '-q', '-b', 'main'); g(root, 'remote', 'add', 'origin', origin)
  g(root, 'config', 'user.name', 't'); g(root, 'config', 'user.email', 't@t')
  const all: Record<string, string> = {
    [SPEC]: specText('승인 전.', { compare: COMPARED }), [GOAL]: '# 비전\r\n\r\n**비전.** 첫 글\r\n\r\n## 비전에 더할 것\r\n\r\n1. **빠르게.** 하나\r\n2. **쉽게.** 둘\r\n\r\n마지막 줄',
    [RULES]: '# Rules\n\n- **Never changed without permission.** x\n  - guides: `.agents/rules/`, `.agents/goals/`, `AGENTS.md`\n\nkeep this line\n', 'AGENTS.md': '# 지침\n\n한 줄\n',
    '.agents/decisions.md': '# 결정 기록\n\n## 결정\n\n- **D1.** 하나\n', '.agents/notes/a.md': '# 기록\n', '.agents/specs/README.md': '# 쓰는 법\n',
    [TODO]: '# 할 일\n\n## 내가 할 일\n\n- **1 앱을 깐다.**\n\n## 다음\n\n- **2 표를 고친다.** 글\n  - Q1. 어느 표인가요?\n- **3 이름을 바꾼다.**\n\n## 나중에\n',
    'docs/about/index.yaml': TABS, 'docs/about/home/a.md': '# 소개\n', 'src/a.ts': '1\n', ...files,
  }
  for (const [f, text] of Object.entries(all)) put(root, f, text)
  // 시험의 조건이 근거로 적는 것: 합친 PR #8 · #9와 그림 a.png · b.png (근거는 main에 있는 것만 센다)
  for (const n of ['a', 'b']) put(root, `shots/${n}.png`, 'png')
  g(root, 'add', '-A'); g(root, 'commit', '-qm', '처음'); for (const n of [8, 9]) g(root, 'commit', '--allow-empty', '-qm', `근거로 적는 일 (#${n})`); g(root, 'push', '-q', 'origin', 'main'); g(root, 'fetch', '-q', 'origin')
  g(tmp, 'clone', '-q', origin, other)
  /** GitHub의 main을 다른 사람이 바꾼다 */
  const mainChanged = (f: string, text: string | null, message = '남의 고침 (#90)') => {
    g(other, 'fetch', '-q', 'origin'); g(other, 'checkout', '-q', '-B', 'main', 'origin/main')
    if (text === null) fs.rmSync(path.join(other, f)); else put(other, f, text)
    g(other, 'add', '-A'); g(other, 'commit', '-qm', message); g(other, 'push', '-q', 'origin', 'main')
  }
  const onMain = (f: string) => g(origin, 'show', `main:${f}`)
  /** main의 글에 적힌 「맞음」을 앱이 연 확인 대화의 결과로 만든다: 앱의 PR이 남기는 기록을 더해 합친다 */
  const recorded = (f: string) => {
    const lines = readSpecDoc(onMain(f), { file: f }).conditions.list.flatMap((c) => (c.review?.claimed ? [pressedLine(f, okKey(c.id), { sum: c.sum, date: c.review.text.slice(0, 10) })] : []))
    mainChanged(f, `${onMain(f)}\n`, `${DOC_PR}5 보기 명세」 확인한 결과를 적음 (#7)\n\n${lines.join('\n')}`); g(root, 'fetch', '-q', 'origin')
  }
  const st: { prs: FakePr[]; checks: string; conflict: boolean; down: boolean; calls: string[][]; failMerge: string; /** 합친 main을 받지 못한다 */ stale: boolean; /** 시험의 시계를 이만큼 앞으로 (ms) */ later: number; /** 도는 앱의 잠긴 글 목록. 없으면 main과 같다 */ running?: string[]; /** 검사를 다시 돌리지 못하는 까닭 */ noRerun?: string } = { prs: [], checks: 'SUCCESS', conflict: false, down: false, calls: [], failMerge: '', stale: false, later: 0 }
  const head = (p: FakePr) => g(origin, 'rev-parse', p.branch).trim()
  const changed = (p: FakePr) => g(origin, 'diff', '--name-only', `main...${p.branch}`).split('\n').filter(Boolean)
  const gh = async (_dir: string, args: string[]): Promise<string> => {
    st.calls.push(args)
    if (st.down) throw Object.assign(new Error('gh'), { stderr: 'could not connect to GitHub' })
    const after = (k: string) => args[args.indexOf(k) + 1]!
    const isBranch = (p: FakePr) => { try { head(p); return true } catch { return false } }
    for (const p of st.prs) if (p.state === 'open' && !isBranch(p)) p.state = 'closed'
    if (args.some((a) => a.includes('/commits?'))) return JSON.stringify({ message: '글\n\n설명', emails: [], merge: false })
    if (args[0] === 'api') { const p = st.prs.find((x) => x.number === Number(/pulls\/(\d+)\//.exec(args.join(' '))?.[1]))!; return changed(p).map((f) => JSON.stringify([f, null])).join('\n') }
    if (args[1] === 'list') { const p = st.prs.filter((x) => (!args.includes('--head') || x.branch === after('--head')) && x.state === after('--state')); return JSON.stringify(p.map((x) => ({ number: x.number, url: `https://example.com/pull/${x.number}`, isCrossRepository: false, mergeCommit: x.sha ? { oid: x.sha } : null, title: x.title, body: x.body, headRefName: x.branch, isDraft: false, createdAt: x.at ?? DAY, updatedAt: x.touched ?? x.at ?? DAY, files: x.state === 'open' ? changed(x).map((p) => ({ path: p })) : [] }))) }
    if (args[1] === 'create') { st.prs.push({ number: 100 + st.prs.length, branch: after('--head'), title: after('--title'), body: after('--body'), state: 'open', at: new Date(Date.parse(`${DAY}T12:00:00`) + st.later).toISOString() }); return '' }
    if (args[0] === 'run') { if (args[1] === 'rerun' && st.noRerun) throw new Error(st.noRerun); return '' }
    const p = st.prs.find((x) => x.number === Number(args[2]))!
    if (args[1] === 'checks') return JSON.stringify([{ name: 'check', state: st.checks, link: 'https://example.com/o/r/actions/runs/55/job/1' }])
    if (args[1] === 'merge') {
      if (st.failMerge) throw new Error(st.failMerge)
      if (after('--match-head-commit') !== head(p)) throw new Error('head changed')
      g(other, 'fetch', '-q', 'origin'); g(other, 'checkout', '-q', '-B', 'main', 'origin/main'); g(other, 'merge', '--squash', '-q', `origin/${p.branch}`); g(other, 'commit', '-qm', `${after('--subject')}\n\n${args.includes('--body') ? after('--body') : p.body}`); g(other, 'push', '-q', 'origin', 'main')
      p.state = 'merged'; p.sha = g(other, 'rev-parse', 'HEAD').trim()
      return ''
    }
    if (args[1] === 'view') return JSON.stringify({ title: p.title, headRefOid: p.state === 'open' ? head(p) : '', changedFiles: p.state === 'open' ? changed(p).length : 0, isDraft: false, isCrossRepository: false, body: p.body, mergeable: st.conflict ? 'CONFLICTING' : 'MERGEABLE', mergeCommit: p.sha ? { oid: p.sha } : null })
    return ''
  }
  const work = appWorktrees(root, base, undefined, { ...THIS_APP, checks: [] }, gh)
  // 대화
  const claims: SpecClaim[] = [], sent: { id: string; text: string }[] = [], made: NewChatBody[] = [], links: Parameters<DocChats['create']>[1][] = [], rows = new Map<string, DocChat>()
  const say: { error: string | null; /** 대화가 말을 받지 못한다 */ deaf: boolean } = { error: null, deaf: false }
  const chats: DocChats = {
    get: (id) => { const c = rows.get(id); if (!c) throw new Error('no chat'); return c },
    send: (id, m) => { if (say.deaf) throw new Error('busy'); sent.push({ id, text: m.text }) },
    create: (b, link) => { made.push(b); links.push(link); const c: DocChat = { id: link?.opened?.id ?? `made-${made.length}`, state: 'running', items: [] }; rows.set(c.id, c); return c },
    specClaims: async () => ({ claims, at: null, error: say.error }),
  }
  /** 대화가 글로 답하고 끝났다 */
  const answer = (id: string, text: string) => rows.set(id, { id, state: 'idle', items: [{ kind: 'text', at: DAY, text }] })
  const claim = (o: { id?: string; pr: number; spec?: string }): SpecClaim => {
    if (o.id && !rows.has(o.id)) rows.set(o.id, { id: o.id, state: 'idle', items: [] })
    return { spec: o.spec ?? SPEC, by: 'line', pr: o.pr, url: '', title: '', branch: 'x', draft: true, empty: false, updated: DAY, stalled: false, holder: o.id ? { kind: 'chat', id: o.id, title: '', state: 'idle', live: false } : { kind: 'outside' } }
  }
  /** 같은 GitHub를 쓰는 다른 컴퓨터: 설정 폴더와 앱 저장소의 사본이 따로다. 대화는 한 곳에 센다 */
  const computer = (name: string) => {
    const root = path.join(tmp, `${name}-app`), config = path.join(tmp, `${name}-config`), base = path.join(config, 'agent-worktrees')
    g(tmp, 'clone', '-q', origin, root); g(root, 'config', 'user.name', 't'); g(root, 'config', 'user.email', 't@t')
    return { root, config, base, work: appWorktrees(root, base, undefined, { ...THIS_APP, checks: [] }, gh) }
  }
  /** 이 서버가 다시 켜진 것처럼 새로 만든다. at = 다른 컴퓨터, claims = 저절로 여는 일을 한 컴퓨터만 (oneComputer.ts) */
  const start = (at: { root: string; config: string; base: string; work: typeof work } = { root, config, base, work }, claims?: OneComputer) => {
    const { root, config, base, work } = at
    let writer: AppDocsWriter | undefined, checker: ReturnType<typeof appDocsChecker> | undefined
    const pending: PendingDocs = { text: (p, x, from) => writer?.pending.text(p, x, from) ?? x, saved: (p, from) => writer?.pending.saved(p, from) ?? null, marks: (p) => writer?.pending.marks(p) ?? { pressed: {}, opened: null }, writes: () => writer?.pending.writes() ?? [], checks: () => checker?.rows() ?? [] }
    const talks = specTalks({ configDir: config })
    const docs = appDocsReader({ root, admin: true, chats: base, pending, talks, now: () => 0, running: () => { try { return st.running ?? protectedPaths(onMain(RULES)) } catch { return null } } })
    const now = () => new Date(Date.parse(`${DAY}T12:00:00`) + st.later)
    writer = appDocsWriter({ docs, work, talks, configDir: config,chats: () => chats, now, online: async () => !st.down, refresh: async () => { if (st.down || st.stale) throw new Error('offline'); g(root, 'fetch', '-q', 'origin') }, stopPr: async (n) => { stopped.push(n) } })
    checker = appDocsChecker({ docs, writer, configDir: config, chats: () => chats, accounts: () => undefined, now, ...(claims && { claims }) })
    return { docs, writer, checker, talks }
  }
  const stopped: number[] = []
  const text = async (docs: { file(p: string): Promise<{ text: string | null } | null> }, p: string) => (await docs.file(p))!.text!
  const hash = async (docs: { file(p: string): Promise<{ text: string | null } | null> }, p: string) => sha256(await text(docs, p))
  return { tmp, root, origin, base, config, st, work, claims, claim, sent, made, links, rows, say, answer, start, computer, stopped, mainChanged, recorded, onMain, text, hash, g, put, /** 뒤에서 도는 git이 아직 쓰는 중이면 ENOTEMPTY가 난다: 잠깐 뒤 다시 지운다 */ clean: () => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) }
}
export type Fixture = ReturnType<typeof fixture>
