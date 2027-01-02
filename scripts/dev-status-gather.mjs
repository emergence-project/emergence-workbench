// 앱 없이 개발 현황의 재료를 모은다 (agent-dev-status.mjs가 쓴다, 명세 133 PR 2b). 줄을 만드는 것은 packages/core/src/dev-status.mjs다.
// 앱 서버(apps/server/src/appDocs.ts)와 같은 것을 같은 차례로 읽는다: 받아 둔 origin/main의 글 · 열린 PR · 작업 폴더의 초안. apps/server/src/devStatus.test.ts가 둘의 글을 견준다.
// 설치 없이 돌고 아무것도 쓰지 않는다. 저장소가 공개라 누구나 PR을 연다: 이 컴퓨터의 gh 계정이 이 저장소의 브랜치에서 연 PR만 글을 읽는다.
import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { branchAgent, historyRow, PRESSED_GREP, readPressed, readSpecDoc, sameSpec, specApproval, specHistory, specLines, specLinkOf } from '../packages/core/src/spec-doc.mjs'
import { realFrom } from '../packages/core/src/spec-evidence.mjs'
import { branchOnly, linkSpecPrs, nameStatus } from '../packages/core/src/spec-progress.mjs'
import { revisitOf } from '../packages/core/src/spec-revisit.mjs'
import { buildDevStatus, ciOf, readTodo, repoWeb, STALLED_DAYS, TODO_FILE } from '../packages/core/src/dev-status.mjs'
import { foldersInOrder, gatherWork } from '../apps/server/src/devWork.mjs'
import { seenTexts } from '../apps/server/src/approvedText.mjs'

const LIMIT_MS = 5000
export const MAX_TEXT = 1024 * 1024
const MAX_FOLDERS = 60
const MAX_PRS = 20
export const MAIN = 'refs/remotes/origin/main'
const DRAFT = /^\.agents\/(?:specs|goals)\/(?!README\.md$)[^/\\]+\.md$/
const DOC = /^\.agents\/(?:specs|goals)\/(?:archive\/)?(?!README\.md$)[^/]+\.md$/

/** 바깥 명령 하나. 늦어도 until까지는 끝낸다: 대화 시작 훅에는 전체 시간 한도가 있다 */
export const runner = (cwd, until) => (cmd, args, opts = {}) => new Promise((resolve) => {
  const limit = Math.max(1, Math.min(LIMIT_MS, until - Date.now()))
  execFile(cmd, args, { cwd, encoding: 'utf8', timeout: limit, maxBuffer: 64 << 20, ...opts }, (err, stdout, stderr) => {
    if (!err) return resolve({ ok: true, out: stdout })
    // 까닭은 오류를 말하는 줄을 고른다 (node가 죽으면 마지막 줄은 「Node.js v22…」라 까닭이 보이지 않는다)
    const lines = String(stderr).split('\n').map((l) => l.trim()).filter((l) => l && !/^Node\.js v\d/.test(l))
    const why = err.killed ? `${Math.round(limit / 1000)}초 안에 끝나지 않음` : err.code === 'ENOENT' ? `${cmd} 없음` : ([...lines].reverse().find((l) => /error/i.test(l)) ?? lines.at(-1) ?? err.message).slice(0, 120)
    resolve({ ok: false, why, timedOut: Boolean(err.killed) })
  })
})

// ---------- main의 글 ----------
async function readMain(run, commit) {
  const tree = await run('git', ['ls-tree', '-r', '-l', '-z', commit])
  if (!tree.ok) throw new Error(tree.why)
  /** @type {{ path: string, id: string, size: number }[]} */
  const wanted = []
  const files = new Set()
  for (const l of tree.out.split('\0')) {
    const m = /^(\d+) blob ([0-9a-f]+) +(\d+)\t([\s\S]+)$/.exec(l)
    if (!m) continue
    const [, mode, id = '', size, file = ''] = m
    files.add(file)
    if (mode !== '120000' && Number(size) <= MAX_TEXT && (DOC.test(file) || file === TODO_FILE)) wanted.push({ path: file, id, size: Number(size) })
  }
  const texts = new Map(), updated = new Map(), merged = [], commits = []
  if (wanted.length) {
    const r = await run('git', ['show', '--no-textconv', ...wanted.map((x) => x.id)], { encoding: 'buffer' })
    if (!r.ok) throw new Error(r.why)
    let at = 0
    for (const { path: p, size } of wanted) { texts.set(p, r.out.subarray(at, at + size).toString('utf8')); at += size }
  }
  const log = await run('git', ['-c', 'core.quotepath=false', 'log', '--first-parent', '-M', '--name-status', '--date=short-local', '--format=%x01%cd%x09%H%x09%s%x02%b%x02', commit])
  if (!log.ok) throw new Error(log.why)
  for (const block of log.out.split('\x01').slice(1)) {
    const [head = '', body = '', rest = ''] = block.trimEnd().split('\x02'), { files: changed, adds } = nameStatus(rest), [date = '', id = '', title = ''] = head.split('\t')
    const n = /\(#(\d+)\)$/.exec(title)?.[1]
    for (const f of changed) if (!updated.has(f)) updated.set(f, date)
    if (n) merged.push({ number: Number(n), title, body: specLines(body), branch: '', state: 'merged', date, files: changed, adds })
    commits.push(historyRow(id, title, rest))
  }
  // 사용자가 앱에서 누른 「확인함」. 읽지 못하면(null) 하나도 세지 않고 완료로도 보지 않는다
  const said = await run('git', ['log', '--first-parent', '--reverse', ...PRESSED_GREP, '--format=%x01%B%n%x02%H', commit])
  return { files, texts, updated, merged, pressed: readPressed(said.ok ? said.out.split('\x01').slice(1) : null, specHistory(files, commits)) }
}

// ---------- 열린 PR ----------
const REPO = 'repos/{owner}/{repo}'
const NO_ACCOUNT = '이 컴퓨터의 GitHub 계정을 알 수 없음'
/** gh pr list는 GraphQL을 쓴다. GraphQL을 막은 곳(클라우드 Claude Code 세션)에서는 같은 것을 REST(gh api)로 다시 받는다 */
async function openPrs(run) {
  const rest = async (url) => {
    const r = await run('gh', ['api', url])
    if (!r.ok) return r
    try { return { ok: true, data: JSON.parse(r.out) } } catch { return { ok: false, why: 'gh api 출력을 읽지 못함' } }
  }
  const [r, who] = await Promise.all([run('gh', ['pr', 'list', '--state', 'open', '--limit', '100', '--json', 'number,title,headRefName,headRefOid,author,isCrossRepository,files,updatedAt,url,body,isDraft,statusCheckRollup,autoMergeRequest']), run('gh', ['api', 'user', '--jq', '.login'])])
  // 이 컴퓨터의 계정을 모르면 모든 PR을 남의 것으로 본다. 그러면 누가 무엇을 맡았는지도 모른다
  const me = who.ok ? who.out.trim() : '', done = (prs) => ({ ok: true, prs, why: me ? null : NO_ACCOUNT })
  const shape = (p, checks) => ({
    ...(p.filesMissing && { filesMissing: true }),
    number: p.number, title: p.title, body: p.body ?? '', branch: p.headRefName, oid: p.headRefOid, url: p.url, updatedAt: p.updatedAt, state: 'open', files: (p.files ?? []).map((f) => f.path),
    trusted: !!me && !p.isCrossRepository && p.author?.login === me, draft: !!p.isDraft, ci: ciOf(checks), auto: !!p.autoMergeRequest,
  })
  if (r.ok) { try { return done(JSON.parse(r.out).map((p) => shape(p, p.statusCheckRollup))) } catch { return { ok: false, why: 'gh 출력을 읽지 못함' } } }
  if (r.timedOut) return r
  const alt = await rest(`${REPO}/pulls?state=open&per_page=100`)
  if (!alt.ok) return r
  const prs = await Promise.all(alt.data.map(async (p, i) => {
    const own = !!me && p.user?.login === me, mine = own && i < MAX_PRS
    // 남의 PR은 수만 센다: 파일과 검사를 묻지 않는다
    const [files, checks] = mine ? await Promise.all([rest(`${REPO}/pulls/${p.number}/files?per_page=100`), rest(`${REPO}/commits/${p.head?.sha}/check-runs?per_page=100`)]) : [null, null]
    return shape({ number: p.number, title: p.title, body: p.body, headRefName: p.head?.ref ?? '?', headRefOid: p.head?.sha ?? '', url: p.html_url ?? '', updatedAt: p.updated_at ?? new Date().toISOString(), files: files?.ok ? files.data.map((f) => ({ path: f.filename })) : [], filesMissing: own && !files?.ok,
      isCrossRepository: !p.head?.repo || p.head.repo.full_name !== p.base?.repo?.full_name, author: p.user, isDraft: p.draft, autoMergeRequest: p.auto_merge },
    checks?.ok ? (checks.data.check_runs ?? []).map((c) => ({ __typename: 'CheckRun', name: c.name, startedAt: c.started_at, status: String(c.status).toUpperCase(), conclusion: String(c.conclusion ?? '').toUpperCase() })) : null)
  }))
  return done(prs.sort((a, b) => b.number - a.number))
}

// ---------- 초안 ----------
const real = (d) => { try { return fs.realpathSync(d) } catch { return d } }
function draftsIn(dir) {
  return ['.agents/specs', '.agents/goals'].flatMap((sub) => {
    const at = path.join(dir, sub)
    try {
      // 폴더가 링크면 저장소 밖일 수 있다. 글이 링크면 읽지 않는다
      if (fs.realpathSync(at) !== path.join(fs.realpathSync(dir), sub)) return []
      return fs.readdirSync(at, { withFileTypes: true }).filter((f) => f.isFile() && DRAFT.test(`${sub}/${f.name}`)).flatMap((f) => {
        const file = path.join(at, f.name), st = fs.lstatSync(file)
        return st.isFile() && st.size <= MAX_TEXT ? [{ path: `${sub}/${f.name}`, text: fs.readFileSync(file, 'utf8'), updated: new Date(st.mtimeMs).toISOString() }] : []
      })
    } catch { return [] }
  })
}
/** 믿는 PR을 맡은 앱 고치기 대화 (앱의 appDocs.ts chatOf와 같다) */
const chatOf = (p) => (p.trusted ? branchAgent(p.branch).chat : null)
/** asked = 열린 PR: 그 PR을 맡은 대화의 폴더를 먼저 본다 */
async function folderDrafts(run, root, chats, asked) {
  const trees = await run('git', ['worktree', 'list', '--porcelain'])
  const listed = trees.ok ? trees.out.split('\n\n').filter((b) => !/^prunable/m.test(b)).flatMap((b) => /^worktree (.+)$/m.exec(b)?.[1] ?? []).map(real) : [root]
  const base = real(chats)
  let ids = []
  try { ids = fs.readdirSync(chats, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name) } catch { /* 앱 고치기 대화가 없거나 읽을 수 없다 */ }
  const open = await asked, held = open.ok ? open.prs.flatMap((p) => chatOf(p) ?? []) : []
  const places = [...foldersInOrder(ids.map((id) => path.join(base, id)), held).slice(0, MAX_FOLDERS).map((dir) => ({ dir, kind: 'chat' })), ...foldersInOrder([...new Set(listed)].filter((d) => !d.startsWith(`${base}${path.sep}`))).slice(0, MAX_FOLDERS).map((dir) => ({ dir, kind: 'folder' }))]
  const origin = await run('git', ['remote', 'get-url', 'origin']), out = [], used = new Set()
  for (const { dir, kind } of places) {
    const found = draftsIn(dir)
    // 같은 곳에 다른 앱을 고치는 대화의 폴더도 있다: 이 저장소의 사본만 본다
    if (!found.length || !origin.ok || (await run('git', ['-C', dir, 'remote', 'get-url', 'origin'])).out !== origin.out) continue
    const name = path.basename(dir)
    let id = `${kind}:${name}`
    for (let i = 2; used.has(id); i++) id = `${kind}:${name}:${i}`
    used.add(id)
    out.push(...found.map((d) => ({ ...d, id, pr: null, where: kind === 'chat' ? { ko: '앱 고치기 대화의 작업 폴더', en: 'an app repair chat’s folder' } : { ko: `작업 폴더 ${name}`, en: `folder ${name}` } })))
  }
  return out
}

const link = (prs, m) => linkSpecPrs([...prs, ...m.merged], [...m.files].filter((p) => p.startsWith('.agents/specs/') && DOC.test(p)), m.texts)
/** 명세에 이은 PR만 모은다: 앱이 글을 줬을 때 이 폴더의 초안도 같은 PR로 상태를 읽는다 */
export async function specLinks(run) {
  const [m, open] = await Promise.all([readMain(run, MAIN), openPrs(run)])
  return { linked: link(open.ok ? open.prs : [], m), pressed: m.pressed, why: open.why ?? null }
}

/** gatherWork가 부르는 git. 던지지 않는다. 늦어도 until까지는 끝낸다
 * @type {(until: number) => import('../apps/server/src/devWork.mjs').WorkGit} */
const workGit = (until) => (dir, args, { env, input }) => new Promise((resolve) => {
  const p = execFile('git', ['-C', dir, ...args], { encoding: 'utf8', timeout: Math.max(1, Math.min(LIMIT_MS, until - Date.now())), maxBuffer: 64 << 20, env: { ...process.env, ...env } }, (err, out) => resolve({ code: err ? (typeof err.code === 'number' ? err.code : -1) : 0, out }))
  // git이 글을 다 읽기 전에 끝나면 EPIPE가 난다. 실패는 위에서 안다
  p.stdin?.on('error', () => {})
  p.stdin?.end(input ?? '')
})

/** 앱 없이 모은 개발 현황. until = 하는 일을 합쳐 보기를 끝낼 때(ms) */
export async function gather({ run, root, chats, feedback, until, at = new Date().toISOString() }) {
  const text = async (...a) => { const r = await run('git', a); return r.ok ? r.out.trim() : '' }
  const main = await text('rev-parse', '--verify', '--quiet', `${MAIN}^{commit}`), commit = main || await text('rev-parse', 'HEAD')
  const asked = openPrs(run)
  // 하는 일은 나머지를 막지 않는다: 읽지 못하면 null이고 그 갈래만 「모름」이다.
  // 때가 지나 덜 본 것(cut)도 줄로 보이지 않는다: 이미 합친 일이 섞여 있고 어느 줄이 그런지 가려낼 수 없다. 그 까닭을 적는다
  /** @type {(w: import('../packages/core/src/dev-status.mjs').GatheredWork | null) => { work: typeof w, workWhy?: import('../packages/core/src/dev-status.mjs').WorkWhy }} */
  const known = (w) => (w && !w.cut ? { work: w } : { work: null, ...((w || Date.now() >= until) && { workWhy: 'cut' }) })
  const [m, open, { work, workWhy }, tags, remote, folders, times] = await Promise.all([
    readMain(run, commit), asked, gatherWork({ root, chats, git: workGit(until), until, since: Date.parse(at) - STALLED_DAYS * 86_400_000, prs: asked.then((o) => (o.ok ? o.prs : [])) }).catch(() => null).then(known), text('tag', '--list', 'v*', '--sort=-v:refname'), text('remote', 'get-url', 'origin'), folderDrafts(run, root, chats, asked),
    Promise.all(['FETCH_HEAD', MAIN].map(async (n) => { try { return fs.statSync(path.resolve(root, await text('rev-parse', '--git-path', n))).mtimeMs } catch { return 0 } })),
  ])
  const prs = open.ok ? open.prs : []
  const linked = link(prs, m)
  // main에 한 번이라도 있던 글은 초안이 아니다
  const fresh = (f) => DRAFT.test(f) && !m.files.has(f) && !m.updated.has(f)
  const own = prs.filter((p) => p.trusted && /^[0-9a-f]{40,64}$/.test(p.oid))
  const prText = async (p, f) => {
    const here = await run('git', ['cat-file', 'blob', `${p.oid}:${f}`])
    const r = here.ok ? here : await run('gh', ['api', '-H', 'Accept: application/vnd.github.raw+json', `${REPO}/contents/${f.split('/').map(encodeURIComponent).join('/')}?ref=${p.oid}`])
    return r.ok && r.out.length <= MAX_TEXT ? r.out : null
  }
  const fromPrs = await Promise.all(own.flatMap((p) => p.files.filter(fresh).map((f) => ({ p, f }))).map(async ({ p, f }) => (
    { path: f, text: await prText(p, f), updated: p.updatedAt, id: `pr:${p.number}`, pr: p.number, where: { ko: `PR #${p.number}`, en: `PR #${p.number}` } })))
  // 승인한 명세를 맡은 PR에만 있는 물음 (앱의 appDocs.ts copies와 같은 차례): 앱 대화면 그 작업 폴더의 글, 아니면 PR의 글을 갈라진 때의 글과 견준다
  const approved = [...m.texts].filter(([f, t]) => f.startsWith('.agents/specs/') && !f.includes('/archive/') && specApproval(t).approved)
  const landed = new Set(m.merged.map((p) => p.number)), branches = new Map()
  await Promise.all(own.filter((p) => !landed.has(p.number)).flatMap((p) => {
    const claim = specLinkOf(p.body)?.spec, chat = branchAgent(p.branch).chat
    return approved.filter(([f]) => (claim ? sameSpec(claim, f) : p.files.includes(f))).map(async ([f, t]) => {
      const held = chat ? folders.find((d) => d.path === f && d.id.startsWith('chat:') && d.id.endsWith(chat)) : undefined
      const copy = held?.text ?? (p.files.includes(f) ? await prText(p, f) : null)
      if (copy === null || copy === t) return
      const dir = held ? path.join(chats, held.id.slice('chat:'.length)) : root, from = await run('git', ['-C', dir, 'merge-base', held ? 'HEAD' : p.oid, MAIN])
      const base = from.ok ? await run('git', ['-C', dir, 'cat-file', 'blob', `${from.out.trim()}:${f}`]) : from
      branches.set(f, [...(branches.get(f) ?? []), { source: { id: held?.id ?? `pr:${p.number}` }, pr: p.number, ...branchOnly(copy, base.ok ? base.out : null, t) }].sort((a, b) => a.pr - b.pr))
    })
  }))
  const drafts = new Map()
  // 앱과 같은 차례: 그 PR을 맡은 대화의 글, 믿는 PR의 글, 나머지 폴더의 글
  const isOwn = (d) => d.id.startsWith('chat:') && own.some((p) => { const chat = chatOf(p); return !!chat && d.id.endsWith(chat) && p.files.includes(d.path) })
  for (const d of [...fromPrs, ...folders.filter((x) => fresh(x.path))].filter((x) => x.text !== null).sort((a, b) => Number(isOwn(b)) - Number(isOwn(a)))) {
    const had = drafts.get(d.path), oid = prs.find((p) => p.number === d.pr)?.oid
    // 승인 줄에 적을 커밋은 글이 같을 때만 그 PR의 것이다
    if (had) { if (d.pr) had.prs.push(d.pr); if (d.text === had.text) had.commit ??= oid; continue }
    drafts.set(d.path, { spec: readSpecDoc(d.text, { file: d.path, prs: linked, updated: d.updated.slice(0, 10) }), from: d.id, where: d.where, prs: d.pr ? [d.pr] : [], text: d.text, commit: oid })
  }
  const last = Math.max(...times)
  // 승인한 뒤 다섯 칸이 바뀌었는지는 앱과 같은 함수로 main의 커밋과 견준다. 읽지 못하면 승인을 기다리는 것으로 본다
  const seenOf = seenTexts({ main: commit, read: async (a) => { const r = await run('git', a); if (!r.ok) throw new Error(r.why); return r.out }, blobAt: async (c, f) => { const r = await run('git', ['cat-file', 'blob', `${c}:${f}`]); return r.ok ? r.out : null } })
  const seen = new Map()
  await Promise.all([...m.texts].filter(([p]) => p !== TODO_FILE && !p.includes('/archive/')).map(async ([p, t]) => { seen.set(p, await seenOf(p, t, m.updated.get(p) ?? null)) }))
  // 근거가 진짜인지는 앱과 같이 main의 git 기록과 파일 목록으로 본다
  const real = realFrom(m.merged.map((p) => p.number), m.files, remote)
  const when = { today: new Date(at).toLocaleDateString('sv-SE'), merged: new Set(m.merged.map((p) => p.number)) }
  const specs = [...[...m.texts].filter(([p]) => p !== TODO_FILE).map(([p, t]) => ({ revisit: revisitOf(t, { file: p, ...when }), spec: readSpecDoc(t, { file: p, prs: linked, updated: m.updated.get(p) ?? null, pressed: m.pressed(p), real, ...seen.get(p) }), text: t, commit, ...(branches.has(p) && { branches: branches.get(p) }) })), ...drafts.values()]
  const status = buildDevStatus({
    specs, prs, work, workWhy, merged: m.merged, todo: readTodo(m.texts.get(TODO_FILE) ?? ''), feedback, chats: null, version: tags.split('\n')[0] || null, repo: repoWeb(remote), at,
    mainAt: main && last ? new Date(last).toISOString() : null, prsAt: open.ok ? at : null, prsError: open.why ?? null,
  })
  return { status, specs, prs, work, workWhy, at, linked, pressed: m.pressed, why: open.why ?? null, main: !!main }
}
