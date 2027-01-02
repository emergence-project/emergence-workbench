/**
 * 하는 일 (명세 135): 이 컴퓨터의 작업 폴더(커밋하지 않은 고침까지)와 GitHub에 올린 브랜치에서 아직 main에 없는 일을 찾고, 하는 일끼리 · main과 합쳐 보아 부딪히는 파일을 찾는다.
 * 앱 서버(devStatus.ts)와 `pnpm agent:dev-status`(scripts/dev-status-gather.mjs)가 함께 쓴다. 스크립트가 설치 없이 돌아야 해서 .mjs이고 node 말고 아무것도 import하지 않는다. 타입은 devWork.d.mts.
 * - 작업 폴더에서는 `git status`만 부른다. 고친 파일은 임시 index와 임시 객체 폴더에서 커밋으로 만들어 견준다: 그 폴더의 index · 파일 · 참조는 그대로이고, 객체도 더하지 않는다. 임시 폴더는 끝나면 지운다.
 * - 합쳐지는가는 `git merge-tree --write-tree`의 종료 값으로만 안다 (0 = 합쳐짐, 1 = 부딪힘). 부딪혀도 파일 목록이 빌 수 있다.
 * - 이미 합친 일은 내용으로 안다: 그 일을 main이나, 그 일을 squash로 합쳤을 main의 커밋에 합쳐 보아 바뀌는 것이 없으면 이미 들어간 것이다. 브랜치 이름은 믿지 않는다: 합친 뒤 같은 이름으로 더 일할 수 있다.
 * - 알 수 없으면 숨기지 않는다. 경로는 싣지 않고 폴더 이름만 준다.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const MAIN = 'refs/remotes/origin/main'
/** 한 번에 돌리는 git의 수 */
const PARALLEL = Math.max(4, Math.min(16, os.availableParallelism()))
/** 앱 고치기 대화의 작업 폴더들이 있는 폴더의 이름 (<설정 폴더>/agent-worktrees) */
const CHATS = 'agent-worktrees'
const MAX_FOLDERS = 60
const MAX_BRANCHES = 300
/** 서로 견주는 일의 수. 넘으면 최근 것부터 견준다 */
const MAX_PAIRED = 100
/** 견주려고 읽는 커밋하지 않은 파일의 크기와 수 */
const MAX_BLOB = 5 << 20
const MAX_DIRTY = 2000
/** 이 일을 합쳤을 만한 main의 커밋을 몇 개까지 견주는가 */
const PICKS = 3
/** git이 저절로 돌리는 것을 끈다: 작업 폴더는 에이전트가 쓰는 곳이다 (gitBox.ts QUIET와 같은 까닭) */
const QUIET = ['core.quotepath=false', 'core.fsmonitor=false', 'core.hooksPath=/dev/null'].flatMap((c) => ['-c', c])
const WHO = { GIT_AUTHOR_NAME: 'dev-status', GIT_AUTHOR_EMAIL: 'none', GIT_AUTHOR_DATE: '1000000000 +0000', GIT_COMMITTER_NAME: 'dev-status', GIT_COMMITTER_EMAIL: 'none', GIT_COMMITTER_DATE: '1000000000 +0000' }

const real = (d) => { try { return fs.realpathSync(d) } catch { return d } }
const iso = (ms) => new Date(ms).toISOString()
const parts = (out) => out.split('\0').filter(Boolean)

/** `git status --porcelain=v2 --branch -z`의 답 */
export function readStatus(out) {
  const r = { head: null, branch: null, dirty: [] }
  const rest = (s, n) => s.split(' ').slice(n).join(' ')
  const all = out.split('\0')
  for (let i = 0; i < all.length; i++) {
    const l = all[i]
    if (l.startsWith('# branch.oid ')) { const v = l.slice(13); r.head = /^[0-9a-f]{40,64}$/.test(v) ? v : null }
    else if (l.startsWith('# branch.head ')) { const v = l.slice(14); r.branch = v === '(detached)' ? null : v }
    else if (l.startsWith('1 ')) r.dirty.push(rest(l, 8))
    else if (l.startsWith('2 ')) { r.dirty.push(rest(l, 9)); if (all[i + 1]) r.dirty.push(all[++i]) }
    else if (l.startsWith('u ')) r.dirty.push(rest(l, 10))
    else if (l.startsWith('? ')) r.dirty.push(l.slice(2))
  }
  return r
}

export async function gatherWork({ root, work, chats, git, prs, since, until = Infinity, memo = new Map(), kept }) {
  const mine = kept ?? keepWork(), late = { cut: false }
  try {
    const r = await collect({ root, work, chats, prs, since, memo, kept: mine, late, git: limited(git, until, late) })
    return r && late.cut ? { ...r, cut: true } : r
  } finally { if (!kept) await mine.drop() }
}

/**
 * 작업 폴더를 볼 차례: 열린 PR을 맡은 대화(held = 그 브랜치 이름의 끝)의 것, 그다음 최근에 쓴 것부터.
 * 보는 수에 한도가 있어, 읽은 차례대로 자르면 폴더가 많은 컴퓨터에서 새 대화의 폴더가 빠진다 (2027-01-02).
 * 폴더의 때는 안쪽 파일을 고쳐도 그대로라, 글 폴더와 git이 쓰는 파일의 때를 함께 본다
 */
export function foldersInOrder(dirs, held = []) {
  const at = (p) => { try { return fs.statSync(p).mtimeMs } catch { return 0 } }
  return dirs.map((dir) => ({ dir, held: held.some((id) => path.basename(dir).endsWith(id)), at: Math.max(...['', '.agents/specs', '.agents/goals', '.git/index', '.git/logs/HEAD'].map((f) => at(path.join(dir, f)))) }))
    .sort((a, b) => Number(b.held) - Number(a.held) || b.at - a.at || (a.dir < b.dir ? 1 : -1)).map((x) => x.dir)
}

/** 아직 지우지 않은 임시 폴더. 끝날 때 지운다 */
const left = new Set()
const clean = () => { for (const d of left) try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 3 }) } catch { /* 늦게 끝난 git이 쓰는 중이다 */ } }
/** 외운 답과 임시 폴더를 이만큼만 이어 쓴다: 맥은 며칠 안 쓴 임시 파일을 지운다 */
const KEEP_MS = 86_400_000
/**
 * 앱이 다음에 물을 때까지 들고 있는 임시 폴더와 git의 답 (12/26: 물을 때마다 git을 수백 번 새로 돌려 앱 서버가 2–3초씩 멈췄다).
 * known에는 커밋 이름만으로 답이 정해지는 것만 담는다. 답 속의 커밋은 임시 폴더에 있으므로 둘을 함께 버린다: main이 옮겨 가거나 하루가 지나면 새로 시작한다
 */
export function keepWork() {
  let dir = '', key = '', at = 0
  const known = new Map()
  const drop = async () => {
    const old = dir
    dir = ''; known.clear(); left.delete(old)
    if (old) await fs.promises.rm(old, { recursive: true, force: true, maxRetries: 3 }).catch(() => {})
  }
  return {
    known, drop,
    /** 이 main에서 쓸 임시 폴더 */
    open(main) {
      if (dir && (key !== main || Date.now() - at > KEEP_MS || !fs.existsSync(path.join(dir, 'objects')))) void drop()
      if (!dir) { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-dev-work-')); key = main; at = Date.now(); fs.mkdirSync(path.join(dir, 'objects')); if (!left.size) { process.off('exit', clean); process.once('exit', clean) } left.add(dir) }
      return dir
    },
  }
}

/** 한 번에 PARALLEL개까지. 끝낼 때가 지나면 부르지 않고 실패로 답하고 late.cut을 켠다: 그 결과에는 이미 합친 일이 섞이고 서로 부딪히는 일이 빠진다 (12/27) */
function limited(git, until, late) {
  let busy = 0
  const line = []
  return async (dir, args, o = {}) => {
    if (busy >= PARALLEL) await new Promise((r) => { line.push(r) }); else busy++
    try {
      const r = Date.now() >= until ? { code: -1, out: '' } : await git(dir, [...QUIET, ...args], { ...o, env: { GIT_OPTIONAL_LOCKS: '0', ...o.env } })
      if (r.code < 0 && Date.now() >= until) late.cut = true
      return r
    } finally { const next = line.shift(); if (next) next(undefined); else busy-- }
  }
}

async function collect({ root, work, chats, prs, since, memo, kept, late, git }) {
  const text = async (dir, ...args) => { const r = await git(dir, args); return r.code === 0 ? r.out.trim() : '' }
  let missed = 0

  // ---------- 저장소와 작업 폴더 ----------
  const repoOf = async (dir) => {
    const [common, origin, main, refs, trees] = await Promise.all([
      text(dir, 'rev-parse', '--path-format=absolute', '--git-common-dir'), text(dir, 'remote', 'get-url', 'origin'), text(dir, 'rev-parse', '--verify', '--quiet', `${MAIN}^{commit}`),
      text(dir, 'for-each-ref', `--count=${MAX_BRANCHES}`, '--sort=-committerdate', '--format=%(objectname) %(committerdate:unix) %(symref) %(refname)', 'refs/remotes/origin'), text(dir, 'worktree', 'list', '--porcelain'),
    ])
    return { dir, common, origin, main, refs, trees: trees.split('\n\n').filter((b) => !/^(?:prunable|bare)/m.test(b)).flatMap((b) => /^worktree (.+)$/m.exec(b)?.[1] ?? []).map(real) }
  }
  const [home, side] = await Promise.all([repoOf(root), work && real(work) !== real(root) ? repoOf(work) : null])
  if (!home.main) return null
  // 따로 둔 작업 폴더(registry.workFolder)는 이 저장소의 다른 사본일 때만 본다
  const repos = [home, ...(side && side.common && side.common !== home.common && side.origin && side.origin === home.origin ? [side] : [])]
  const base = chats && real(chats), stores = repos.map((r) => path.join(r.common, 'objects')), listed = [...new Set(repos.flatMap((r) => r.trees))]
  let ids = []
  try { if (base) ids = fs.readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => path.join(base, d.name)) } catch { /* 앱 고치기 대화가 없거나 읽을 수 없다 */ }
  // 떼어 낸 clone은 worktree 목록에 없다. 같은 곳에 다른 앱을 고치는 대화의 폴더도 있어 origin을 본다
  const clones = (await Promise.all(ids.filter((d) => !listed.includes(d)).map(async (d) => {
    try { if (!fs.lstatSync(path.join(d, '.git')).isDirectory()) return [] } catch { return [] }
    return home.origin && await text(d, 'remote', 'get-url', 'origin') === home.origin ? [d] : []
  }))).flat()
  stores.push(...clones.map((d) => path.join(d, '.git', 'objects')))
  const tmp = kept.open(repos.map((r) => r.main).join(' ')), known = kept.known, objects = path.join(tmp, 'objects')
  // 저장소마다 객체가 따로 있다. 새로 만드는 것은 모두 임시 폴더에 들어간다
  const env = { ...WHO, GIT_OBJECT_DIRECTORY: objects, GIT_ALTERNATE_OBJECT_DIRECTORIES: stores.join(path.delimiter) }
  const g = (args, o = {}) => git(root, args, { ...o, env: { ...env, ...o.env } })
  const line = async (args, o) => { const r = await g(args, o); if (r.code !== 0) throw new Error(`git ${args[0]}`); return r.out.trim() }
  const shallow = text(root, 'rev-parse', '--is-shallow-repository')
  /** 커밋 이름만으로 답이 정해지는 git: 한 번 받은 답을 다시 쓴다. 실패와, 나중에 더 받으면 답이 바뀌는 얕은 사본의 답은 외우지 않는다 */
  const sure = async (args) => {
    const key = args.join(' '), had = known.get(key)
    if (had) return had
    const r = await g(args)
    if ((r.code === 0 || r.code === 1) && await shallow === 'false') known.set(key, r)
    return r
  }
  const isIn = async (a, b) => a === b || (await sure(['merge-base', '--is-ancestor', a, b])).code === 0

  // 더 새로 받은 main을 쓴다: 뒤진 main으로 보면 남이 합친 것까지 그 브랜치의 일로 보인다
  const main = repos[1]?.main && await isIn(home.main, repos[1].main) ? repos[1].main : home.main
  const mainTree = await line(['rev-parse', `${main}^{tree}`])
  const history = sure(['log', '--first-parent', '--name-only', '--no-renames', '--format=%x01%H', main]).then((r) => r.out.split('\x01').slice(1).map((b) => { const [id = '', ...names] = b.split('\n'); return { id, files: names.filter(Boolean) } }))

  // ---------- 합쳐 보기 ----------
  /** 합쳐 본 결과. 합쳐 볼 수 없으면(옛 git, 없는 커밋) null */
  async function merge(a, b) {
    const r = await sure(['merge-tree', '--write-tree', '-z', '--name-only', '--no-messages', a, b])
    if (r.code !== 0 && r.code !== 1) return null
    const [tree = '', ...files] = parts(r.out)
    return { clean: r.code === 0, tree, files: [...new Set(files)] }
  }
  const names = async (a, b, filter = []) => parts((await sure(['diff-tree', '-r', '--no-renames', '--name-only', ...filter, '-z', a, b])).out)
  const above = (f) => { const out = []; for (let i = f.lastIndexOf('/'); i > 0; i = f.lastIndexOf('/', i - 1)) out.push(f.slice(0, i)); return out }
  /** 두 일이 부딪힐 수 있는가: 같은 파일을 고쳤거나, 한쪽의 파일이 다른 쪽의 폴더이거나, 한쪽이 파일을 지우거나 옮긴 폴더에 다른 쪽이 손댔다. 나머지는 합쳐 볼 것 없이 합쳐진다 */
  const near = (a, b) => {
    const one = (x, y) => { const at = new Set(y.files.flatMap((f) => [f, ...above(f)])); return x.files.some((f) => at.has(f)) || x.gone.some((f) => above(f).some((d) => at.has(d))) }
    return one(a, b) || one(b, a)
  }
  const commit = async (tree, parent) => { const r = await sure(['commit-tree', tree, '-p', parent, '-m', 'dev-status']); if (r.code !== 0) throw new Error('git commit-tree'); return r.out.trim() }

  /** 갈라진 뒤에 같은 파일을 가장 많이 고친 main의 커밋들: 이 일을 squash로 합쳤다면 그 가운데 있다. 겹치는 파일이 양쪽의 절반도 안 되면 그 일을 합친 커밋이 아니다 */
  async function picks(from, files) {
    const all = await history, end = all.findIndex((c) => c.id === from), mine = new Set(files)
    return all.slice(0, end < 0 ? undefined : end).map((c, i) => ({ id: c.id, i, same: c.files.filter((f) => mine.has(f)).length, size: c.files.length })).filter((c) => c.same > 0 && c.same * 2 >= Math.min(c.size, mine.size))
      .sort((a, b) => b.same - a.same || a.size - b.size || a.i - b.i).slice(0, PICKS)
  }
  /** 커밋 하나에서 main에 아직 없는 것. done = 남은 것이 없음, main = main과 부딪히는 파일 (null = 합쳐 보지 못함), tip = 다른 일과 견줄 커밋 */
  async function settle(x) {
    const from = await sure(['merge-base', main, x]), at = from.out.trim()
    // main과 이어지지 않은 브랜치(PR에 넣을 그림만 둔 곳)는 합칠 일이 아니다. 얕은 사본에서는 모두 그렇게 보이므로 숨기지 않는다
    if (from.code === 1 && await shallow === 'false') return { done: true }
    if (from.code !== 0) return { done: false, tip: null, files: [], main: null }
    let files = await names(at, x), tip = x, r = files.length ? await merge(main, x) : null
    if (!files.length || (r?.clean && r.tree === mainTree)) return { done: true }
    const tried = []
    for (const c of await picks(at, files)) {
      const m = await merge(c.id, x), left = m?.clean ? await names(c.id, m.tree) : null
      if (left && !left.length) return { done: true }
      if (m && left) tried.push({ id: c.id, tree: m.tree, left })
    }
    // 앞부분만 합쳐졌으면 남은 것만 본다: 합친 부분은 그 뒤의 main과 거짓으로 부딪힌다
    const best = tried.sort((a, b) => a.left.length - b.left.length)[0]
    if (best && best.left.length < files.length) { tip = await commit(best.tree, best.id); files = best.left; r = await merge(main, tip); if (r?.clean && r.tree === mainTree) return { done: true } }
    if (!r) return { done: false, tip, files, main: null }
    // 합쳐지는 일은 main 위에 얹어 견준다: 갈라진 때가 달라도 서로의 고침만 견준다
    if (r.clean) return { done: false, tip: await commit(r.tree, main), files: await names(main, r.tree), gone: await names(main, r.tree, ['--diff-filter=D']), main: [] }
    return { done: false, tip, files, gone: await names(best && tip !== x ? best.id : at, tip, ['--diff-filter=D']), main: r.files.length ? r.files : files }
  }
  const settled = new Map()
  const see = (x) => { if (!settled.has(x)) settled.set(x, settle(x).catch(() => ({ done: false, tip: null, files: [], main: null }))); return settled.get(x) }
  /** 그 브랜치에만 있는 커밋의 때와 `명세:` 줄, 새것부터 */
  async function told(x) {
    const r = await sure(['log', '-z', '-n', '200', '--format=%ct%n%B', `${main}..${x}`]), rows = r.code === 0 ? parts(r.out) : [], when = rows.map((c) => Number(c.split('\n')[0]) * 1000)
    return { when, lines: rows.flatMap((c) => c.split('\n').filter((l) => /^\s*(?:[-*]\s+)?명세:/.test(l))) }
  }

  // ---------- 작업 폴더의 고침 ----------
  let n = 0
  const run = `${Date.now()}-${Math.random().toString(36).slice(2)}`
  /** 커밋하지 않은 고침까지 담은 커밋을 임시 폴더에 만든다. 크거나 보통 파일이 아닌 것은 빼고 partial로 알린다 */
  async function snapshot(dir, head, dirty) {
    const gone = [], kept = [], times = []
    let partial = dirty.length > MAX_DIRTY
    for (const f of dirty.slice(0, MAX_DIRTY)) {
      try {
        const st = fs.lstatSync(path.join(dir, f))
        times.push(st.mtimeMs)
        if (!st.isFile() || st.size > MAX_BLOB || f.includes('\n')) partial = true
        else kept.push({ f, mode: st.mode & 0o111 ? '100755' : '100644' })
      } catch { gone.push(f) }
    }
    // 색인은 이번에만 쓴다: 임시 폴더를 하루까지 이어 쓰므로, 두면 물을 때마다 고친 폴더 수만큼 쌓인다
    const at = path.join(tmp, `index-${run}-${n++}`)
    try {
      const index = { env: { GIT_INDEX_FILE: at } }
      const blobs = kept.length ? (await line(['hash-object', '-w', '--no-filters', '--stdin-paths'], { input: `${kept.map((k) => path.join(dir, k.f)).join('\n')}\n` })).split('\n') : []
      if (blobs.length !== kept.length) throw new Error('hash-object')
      await line(['read-tree', head], index)
      await line(['update-index', '-z', '--index-info'], { ...index, input: [...gone.map((f) => `0 ${'0'.repeat(head.length)}\t${f}\0`), ...kept.map((k, i) => `${k.mode} ${blobs[i]}\t${k.f}\0`)].join('') })
      return { id: await commit(await line(['write-tree'], index), head), partial, times }
    } catch { return { id: null, partial: true, times } } finally { await fs.promises.rm(at, { force: true }).catch(() => {}) }
  }
  const dirs = foldersInOrder([...listed, ...clones]).slice(0, MAX_FOLDERS)
  const folders = (await Promise.all(dirs.map(async (dir) => {
    const r = await git(dir, ['status', '--porcelain=v2', '--branch', '-z', '--untracked-files=all', '--no-renames', '--ignore-submodules=all'])
    if (r.code !== 0) { missed++; return [] }
    const s = readStatus(r.out)
    if (!s.head) return []
    const snap = s.dirty.length ? await snapshot(dir, s.head, s.dirty) : null
    return [{ dir, name: path.basename(dir), chat: path.basename(path.dirname(dir)) === CHATS, head: s.head, branch: s.branch, dirty: s.dirty, snap }]
  }))).flat()

  // ---------- 일 하나씩 ----------
  const remote = new Map()
  for (const l of repos.flatMap((r) => r.refs.split('\n'))) {
    const [id = '', at = '', link = '', ...ref] = l.split(' '), branch = ref.join(' ').replace('refs/remotes/origin/', '')
    if (id && !link && branch && branch !== 'main' && !(remote.get(branch)?.at >= Number(at))) remote.set(branch, { id, at: Number(at) })
  }
  /** @type {Map<string, any[]>} 같은 브랜치를 연 폴더는 한 일이다. main과 브랜치 없는 폴더는 폴더마다 한 일이다 */
  const by = new Map([...remote.keys()].map((b) => [b, []]))
  for (const f of folders) { const k = f.branch && f.branch !== 'main' ? f.branch : `\0${f.dir}`; by.set(k, [...(by.get(k) ?? []), f]) }
  /** 커밋들에서 남은 것을 모은다. pr = 그 브랜치의 PR 커밋 */
  async function one(key, places, pushed) {
    let ids = pushed ? [{ id: pushed, dirty: null }] : [], partial = []
    const times = []
    for (const f of places) {
      if (f.snap) { times.push(...f.snap.times); if (f.snap.partial) partial.push(...f.dirty) }
      const id = f.snap?.id ?? f.head
      if (pushed && !f.snap?.id && await isIn(f.head, pushed)) continue
      if (pushed && await isIn(pushed, f.head)) ids = ids.filter((x) => x.id !== pushed)
      ids.push({ id, dirty: f.snap?.id && (await see(f.head)).done ? f.dirty : null })
    }
    const seen = await Promise.all(ids.map(async (x) => ({ ...x, r: await see(x.id) }))), open = seen.filter((x) => !x.r.done)
    if (!open.length && !partial.length) return null
    const logs = await Promise.all(open.map((x) => told(x.id))), made = logs.flatMap((l) => l.when).filter((t) => t !== 1_000_000_000_000), when = [...made, ...times]
    const local = key.startsWith('\0')
    return {
      branch: local ? places[0].branch : key, pr: null, pushed: !local && remote.has(key), folders: places.map((f) => ({ name: f.name, chat: f.chat })),
      files: [...new Set([...open.flatMap((x) => x.dirty ?? x.r.files), ...partial])].sort(), lines: logs.flatMap((l) => l.lines),
      updated: when.length ? iso(when.reduce((a, b) => Math.max(a, b))) : null, started: when.length ? iso(when.reduce((a, b) => Math.min(a, b))) : null,
      main: open.some((x) => x.r.main === null) ? null : [...new Set(open.flatMap((x) => x.r.main))].sort(), tips: open.map((x) => x.r.tip), gone: [...new Set(open.flatMap((x) => x.r.gone ?? []))],
    }
  }
  /** 올리기만 한 브랜치는 커밋이 같으면 답도 같다. 없어도 될 것과 견주지 않을 멈춘 일만 외운다: 견줄 커밋은 임시 폴더와 함께 사라진다 */
  const fresh = new Map()
  const early = new Map([...by].map(([k, places]) => {
    const id = remote.get(k)?.id
    if (places.length || !id) return [k, one(k, places, id)]
    const key = `${main} ${id} ${k}`, had = memo.get(key)
    const x = had === undefined || (had && Date.parse(had.updated) >= since) ? one(k, places, id) : Promise.resolve(had)
    return [k, x.then((r) => { if (!r || (r.main && r.updated && Date.parse(r.updated) < since)) fresh.set(key, r); return r })]
  }))
  const asked = (await prs).filter((p) => p.trusted), taken = new Set(asked.map((p) => p.branch))
  // 믿지 않는 PR의 글은 싣지 않으므로, 그 PR의 커밋을 가리키는 브랜치도 뺀다
  const strangers = new Set((await prs).filter((p) => !p.trusted).map((p) => p.oid))
  const list = (await Promise.all([
    ...asked.map(async (p) => { const r = p.oid ? await one(p.branch, by.get(p.branch) ?? [], p.oid) : null; return { key: `pr:${p.number}`, ...(r ?? { branch: p.branch, pushed: true, folders: [], files: [], lines: [], updated: null, started: null, main: p.oid ? [] : null, tips: p.oid ? [] : [null], gone: [] }), pr: p.number } }),
    ...[...early].filter(([k]) => !taken.has(k) && !(strangers.has(remote.get(k)?.id) && !by.get(k)?.length)).map(async ([k, r]) => { const x = await r; return x && { key: k.startsWith('\0') ? `folder:${dirs.indexOf(k.slice(1))}` : `branch:${k}`, ...x } }),
  ])).filter((x) => x !== null)

  await Promise.all(early.values())
  const before = new Map(memo)
  // 때가 지나 덜 본 답은 외우지 않는다
  if (!late.cut) { memo.clear(); for (const [k, r] of fresh) memo.set(k, r) }

  // ---------- 서로 견주기 ----------
  const paired = list.filter((x) => x.tips.length && x.tips.every(Boolean) && (x.pr !== null || (x.updated && Date.parse(x.updated) >= since)))
    .sort((a, b) => Number(b.pr !== null) - Number(a.pr !== null) || String(b.updated).localeCompare(String(a.updated))).slice(0, MAX_PAIRED)
  const pairs = [], failed = []
  // 만드는 커밋의 이름은 내용으로 정해진다: 두 일이 그대로면 앞서 합쳐 본 답도 그대로다
  const again = async (x, y) => { const key = `${x} ${y}`, r = before.get(key) ?? await merge(x, y); if (r) memo.set(key, r); return r }
  await Promise.all(paired.flatMap((a, i) => paired.slice(i + 1).filter((b) => near(a, b)).map(async (b) => {
    const rs = await Promise.all(a.tips.flatMap((x) => b.tips.map((y) => again(x, y))))
    if (rs.some((r) => r === null)) { failed.push([a.key, b.key]); return }
    const hit = rs.filter((r) => !r.clean)
    if (!hit.length) return
    const all = [...new Set(hit.flatMap((r) => r.files))], both = all.filter((f) => a.files.includes(f) && b.files.includes(f))
    // main과 부딪히는 일은 다른 일과 합쳐도 같은 곳에서 부딪힌다: 둘 다 고친 파일만 남긴다. 그런 일이 아니면 부딪혔다는 사실을 버리지 않는다
    if (both.length || !(a.main?.length || b.main?.length)) pairs.push({ a: a.key, b: b.key, files: (both.length ? both : all).sort() })
  })))
  return { list: list.map(({ tips: _, gone: _gone, ...x }) => x), pairs: pairs.sort((x, y) => (x.a + x.b < y.a + y.b ? -1 : 1)), failed, checked: [...paired, ...list.filter((x) => !x.tips.length)].map((x) => x.key), missed }
}
