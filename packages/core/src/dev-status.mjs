/**
 * 개발 현황 (명세 133): 에이전트가 앱 개발을 시작할 때 읽는 글이자 앱 문서의 「개발 현황」 화면. 앱 서버와 `pnpm agent:dev-status`가 이 함수 하나로 만든다.
 * PR 없는 일과 부딪히는 파일(명세 135)은 apps/server/src/devWork.mjs가 git으로 찾아 work로 준다.
 * 모으는 것(git · gh · 대화)은 부르는 쪽이 하고, 여기서는 받은 것으로 갈래와 줄을 만든다. 앱이 꺼져 있으면 chats만 없다.
 * 스크립트가 설치 없이 돌아야 해서 .mjs로 두고 spec-doc.mjs와 spec-progress.mjs만 import한다. 타입은 dev-status.d.mts.
 */
import { questionLines, sameSpec, specFrontMatter, specLinkOf } from './spec-doc.mjs'
import { branchAsks } from './spec-progress.mjs'

/** 손으로 적는 할 일은 이 파일 하나다. 명세가 없는 일만 적는다 */
export const TODO_FILE = '.agents/todo.md'
/** 에이전트가 받는 글과 접은 화면에서 갈래마다 보이는 줄 수 */
export const STATUS_ROWS = 5
/** PR이 이만큼 바뀌지 않으면 「멈춘 PR」이다 */
export const STALLED_DAYS = 3
/** 다섯 줄만 줄 때 제목과 한 줄의 길이. 갈래 이름을 주면 자르지 않는다 */
const TITLE_MAX = 70
const LINE_MAX = 220
const FILES_SHOWN = 3
/** 명세 파일을 이보다 많이 고친 브랜치는 어느 명세의 일인지 모른다 (spec-doc.mjs MANY_SPECS와 같은 까닭) */
const MANY_SPECS = 5
const TODO_PARTS = { '내가 할 일': 'mine', 다음: 'next', 나중에: 'later' }
const w = (ko, en) => ({ ko, en })

// ---------- 할 일 파일 ----------
/** 탭으로 들여 쓴 줄도 같게 읽는다 */
const spaces = (l) => l.replace(/^[ \t]+/, (m) => m.replaceAll('\t', '    '))
const dedent = (lines) => { const n = Math.min(...lines.filter((l) => l.trim()).map((l) => /^ */.exec(l)[0].length)); return Number.isFinite(n) ? lines.map((l) => l.slice(n)) : lines }
const bare = (s) => s.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/`([^`]*)`/g, '$1').replace(/\s+/g, ' ').trim()

/**
 * 할 일 파일을 읽는다: 갈래(`## 내가 할 일` · `## 다음` · `## 나중에`)마다 `- **번호 제목.** 글` 한 줄씩.
 * 세 갈래 밖에 적힌 줄은 unread에 모은다: 갈래 이름을 잘못 적은 할 일이 말없이 사라지지 않게.
 * 그 아래에 `- 기다림: 무엇`(앞의 일)이나 물음(`- Q1. …`, 명세의 「정할 것」과 같은 꼴)을 적으면 그 할 일은 기다린다. 물음에 `답:`이 있으면 기다리지 않는다
 */
export function readTodo(text) {
  const out = { mine: [], next: [], later: [], unread: [] }
  let part = null, item = null
  const flush = () => {
    if (!item) return
    const nested = dedent(item.lines), waits = [], rest = [], asked = []
    let inQ = false
    for (const l of nested) {
      const wait = /^[-*][ \t]+기다림:[ \t]*(.+)$/.exec(l)
      if (/^[-*][ \t]+(?:\*\*)?Q\d+\./.test(l)) inQ = true
      else if (l.trim() && !/^\s/.test(l)) inQ = false
      if (wait) waits.push(bare(wait[1]))
      else (inQ ? asked : rest).push(l)
    }
    const head = /^\*\*(.+?)\*\*[ \t]*([\s\S]*)$/.exec(item.first), title = bare(head ? head[1] : item.first).replace(/\.$/, '').replace(/^(\d+)\.(?=\s)/, '$1')
    const number = /^(\d+)\s/.exec(title)?.[1]
    out[item.part].push({ id: number ?? title, number: number ? Number(number) : null, title, body: [head?.[2] ?? '', ...rest].join('\n').trim(), waits, questions: questionLines(asked.join('\n'), false) })
    item = null
  }
  for (const l of specFrontMatter(text).body.split(/\r?\n/)) {
    const h = /^##[ \t]+(.+?)[ \t]*$/.exec(l), li = /^[-*][ \t]+(.+)$/.exec(l)
    if (h) { flush(); part = TODO_PARTS[h[1]] ?? null } else if (/^#/.test(l)) { flush(); part = null }
    else if (li && part) { flush(); item = { part, first: li[1], lines: [] } }
    else if (li) out.unread.push(bare(li[1].replaceAll('**', '')))
    else if (item) item.lines.push(spaces(l))
  }
  flush()
  return out
}

/** 화면과 글에 드는 할 일: 같은 번호의 명세가 archive/ 밖에 있으면 그 줄은 뺀다 */
export function openTodos(todo, specs) {
  const taken = new Set(specs.filter((s) => s.kind === 'spec' && !s.archived && !s.design && s.number !== null).map((s) => s.number))
  const list = (rows) => rows.filter((x) => x.number === null || !taken.has(x.number))
  return { mine: list(todo.mine), next: list(todo.next), later: list(todo.later), unread: todo.unread }
}
/** 할 일에 딸린, 아직 답하지 않은 물음. id로 물음 한 장을 연다 */
export const todoAsks = (todos) => [...todos.next, ...todos.later].flatMap((x) => x.questions.filter((q) => !q.answer).map((q) => ({ id: `${x.id}#${q.id}`, title: q.text, todo: x.title, item: x, q })))
/** 명세 · 목표의 답하지 않은 물음. 번호 없는 물음(「내가 읽을 것」의 그 칸)은 승인하면 정한 것으로 본다 */
export const specAsks = (s) => (s.state === '완료' || s.archived || s.design ? [] : s.questions.filter((q) => !q.answer && (q.id !== null || !s.approved)).map((q) => ({ id: `${s.file}#${q.id ?? 'Q'}`, q })))

// ---------- PR ----------
const FAIL = new Set(['FAILURE', 'ERROR', 'TIMED_OUT', 'ACTION_REQUIRED', 'STARTUP_FAILURE'])
/** 같은 이름의 검사가 여럿이면 마지막에 시작한 것만 본다 (끝나지 않은 것은 시작한 때가 비어 있어도 가장 새것): 새 실행이 앞 실행을 취소하면 취소된 것이 목록에 남는다 */
function latest(checks) {
  const byName = new Map(), at = (c) => (c.status && c.status !== 'COMPLETED' ? '9' : String(c.startedAt ?? ''))
  for (const c of checks) {
    const name = c.__typename === 'StatusContext' ? `s:${c.context}` : c.name ? `c:${c.workflowName ?? ''}/${c.name}` : Symbol('이름 없음'), was = byName.get(name)
    if (!was || at(c) >= at(was)) byName.set(name, c)
  }
  return [...byName.values()]
}
/** gh의 statusCheckRollup → CI 한 낱말. 하나라도 실패면 fail, 도는 것이 있으면 run, 취소만 남았으면 cancel, 검사가 없으면 none, 받지 못했으면(null) null */
export function ciOf(all) {
  if (all === null || all === undefined) return null
  if (!all.length) return 'none'
  const states = latest(all).map((c) => (c.__typename === 'StatusContext' ? (c.state === 'PENDING' || c.state === 'EXPECTED' ? 'run' : FAIL.has(c.state) ? 'fail' : 'ok')
    : c.status !== 'COMPLETED' ? 'run' : FAIL.has(c.conclusion) ? 'fail' : c.conclusion === 'CANCELLED' ? 'cancel' : 'ok'))
  return ['fail', 'run', 'cancel'].find((s) => states.includes(s)) ?? 'ok'
}
const CI = { ok: w('CI 통과', 'CI passed'), fail: w('CI 실패', 'CI failed'), run: w('CI 도는 중', 'CI running'), cancel: w('CI 취소됨', 'CI cancelled'), none: w('CI 검사 없음', 'no CI checks') }

/** git remote의 주소 → GitHub의 저장소 주소. GitHub이 아니면 null */
export function repoWeb(remote) {
  const m = /github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/.exec((remote ?? '').trim())
  return m ? `https://github.com/${m[1]}` : null
}

// ---------- 줄 ----------
const join = (parts, by = ' · ') => { const p = parts.filter(Boolean); return w(p.map((x) => x.ko).join(by), p.map((x) => x.en).join(by)) }
const same = (s) => w(s, s)
const base = (p) => (p.endsWith('/') ? p : p.slice(p.lastIndexOf('/') + 1))
const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
const files = (list, missing = false) => {
  if (!list.length && missing) return w('고치는 파일: 받지 못함', 'files: not received')
  if (!list.length) return w('고치는 파일: 적혀 있지 않음', 'files: not written')
  const names = few(list)
  return w(`고치는 파일: ${names.ko}`, `files: ${names.en}`)
}
const few = (list) => { const names = list.slice(0, FILES_SHOWN).map(base).join(', '), more = list.length - FILES_SHOWN; return w(`${names}${more > 0 ? ` 외 ${more}개` : ''}`, `${names}${more > 0 ? ` and ${more} more` : ''}`) }
/** 번호가 겹치는 명세가 있어, 번호로 부를 때는 짧은 제목을 붙인다 */
const called = (s) => { const t = cut(s.title.replace(/^\d+\s+/, ''), 24); return s.number === null ? t : `명세 ${s.number} 「${t}」` }
const dayOf = (iso) => { const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()}` }
const WHERE = { app: w('앱 고치기 대화', 'app repair chat'), outside: w('앱 밖', 'outside the app') }
const CHAT = { running: w('일하는 중', 'working'), waiting: w('답을 기다림', 'waiting for an answer'), queued: w('차례를 기다림', 'queued') }

const isDoc = (f) => /^\.agents\/(?:specs|goals)\//.test(f)

/**
 * PR 없이 하는 일 (명세 135): 작업 폴더와 올린 브랜치. 맡은 명세는 커밋 글의 `명세:` 줄, 고친 명세 파일의 차례로 읽는다.
 * 사흘 동안 고치지 않았으면 멈춘 일이다. 그 브랜치의 대화가 일하는 중이면 아니다
 */
function looseWorks({ work, specs, chats, at }) {
  return (work?.list ?? []).filter((x) => x.pr === null).map((x) => {
    const claim = specLinkOf(x.lines.join('\n'))?.spec, edited = x.files.filter((f) => /^\.agents\/specs\/(?:archive\/)?(?!README\.md$)[^/]+\.md$/.test(f)), paths = claim ? [claim] : edited.length > MANY_SPECS ? [] : edited
    const chat = x.branch ? chats?.find((c) => c.branch === x.branch) : undefined
    return {
      ...x, chat, paths, docs: paths.flatMap((p) => specs.find((s) => sameSpec(s.spec.file, p)) ?? []),
      // 명세 글만 고친 일은 그 명세를 만드는 일이 아니다
      builds: claim || x.files.some((f) => !isDoc(f)) ? paths : [],
      name: x.branch && x.branch !== 'main' ? w(`브랜치 ${x.branch}`, `branch ${x.branch}`) : w(`작업 폴더 ${x.folders[0]?.name}`, `folder ${x.folders[0]?.name}`),
      idle: !chat?.live && !!x.updated && Date.parse(at) - Date.parse(x.updated) >= STALLED_DAYS * 86_400_000,
    }
  }).sort((a, b) => String(b.updated).localeCompare(String(a.updated)))
}

/** 두 일이 같은 파일을 고치는 자리. 폴더로 적은 일은 그 아래의 파일과 겹친다 (파일이 먼저, 폴더는 뒤) */
function clashes(works) {
  const at = new Map(), add = (p, x) => at.set(p, new Set([...(at.get(p) ?? []), x]))
  for (const x of works) for (const p of new Set(x.files)) add(p, x)
  for (const dir of [...at.keys()].filter((p) => p.endsWith('/'))) for (const [p, xs] of [...at]) {
    if (p !== dir && p.startsWith(dir) && [...xs].some((x) => !at.get(dir).has(x))) for (const x of xs) add(dir, x)
  }
  return [...at].map(([file, xs]) => ({ file, works: [...xs] })).filter((c) => c.works.length > 1).sort((a, b) => Number(a.file.endsWith('/')) - Number(b.file.endsWith('/')) || b.works.length - a.works.length || (a.file < b.file ? -1 : 1))
}

/**
 * 개발 현황 하나를 만든다. 넣는 것은 dev-status.d.mts의 DevStatusInput.
 * specs = main의 명세 · 목표와 믿는 초안을 readSpecDoc으로 읽은 것이라, 상태마다의 수가 명세 목록과 같다.
 */
export function buildDevStatus({ specs, prs, merged, todo, feedback = null, chats = null, version = null, repo = null, at, mainAt = null, prsAt = null, prsError = null, work, workWhy }) {
  const doc = (s) => ({ kind: 'doc', path: s.spec.file, ...(s.from && { from: s.from }) }), chatOf = (branch) => chats?.find((c) => c.branch === branch)
  const trusted = prs.filter((p) => p.trusted), others = prs.length - trusted.length
  const local = new Map((work?.list ?? []).filter((x) => x.pr !== null).map((x) => [x.pr, x]))
  const loners = looseWorks({ work, specs, chats, at }), going = loners.filter((x) => !x.idle)
  const touched = (p) => { const x = local.get(p.number); return x?.folders.length && x.updated && x.updated > p.updatedAt ? x.updated : p.updatedAt }
  const stalled = (p) => { const c = chatOf(p.branch); return !(c && c.live) && Date.parse(at) - Date.parse(touched(p)) >= STALLED_DAYS * 86_400_000 }
  const live = specs.filter((s) => s.spec.kind === 'spec' && !s.spec.design && !s.spec.archived), state = (x) => live.filter((s) => s.spec.state === x)
  const open = (s) => trusted.filter((p) => s.spec.agents.some((a) => a.pr === p.number))
  // 그 PR의 브랜치를 연 작업 폴더에서 아직 올리지 않은 고침도 센다
  const all = (p) => [...new Set([...p.files, ...(local.get(p.number)?.folders.length ? local.get(p.number).files : [])])]
  const own = (p) => all(p).filter((f) => !isDoc(f))
  const area = (s) => s.spec.area

  // 하는 중
  const doing = state('진행 중'), held = doing.filter((s) => s.spec.agents.length > 0), free = doing.filter((s) => !s.spec.agents.length), writing = state('작성 중').filter((s) => !s.revisit)
  // 나중에 볼 명세 (명세 142): 때가 된 것은 사용자 차례, 나머지는 기다리는 일이다
  const kept = live.filter((s) => s.revisit), revisitRow = (s) => ({ title: s.spec.title, area: area(s), sub: w(`다시 볼 때: ${s.revisit.when}`, `look again: ${s.revisit.when}`), to: doc(s) })
  const shown = new Set([...live.flatMap((s) => s.spec.agents.map((a) => a.pr)), ...specs.flatMap((s) => s.prs ?? [])])
  /** main과 부딪히는데 맞출 대화가 없는 PR (명세 135). 대화를 모으지 않았으면 앱 고치기 대화의 PR은 맡은 대화가 있는지 모른다 */
  const stuck = (p) => !!local.get(p.number)?.main?.length && (chats === null ? !p.branch.startsWith('claude/app-') : !chatOf(p.branch))
  const loose = trusted.filter((p) => !shown.has(p.number) && !stuck(p)), stopped = trusted.filter((p) => stuck(p) || (stalled(p) && !held.some((s) => s.spec.agents.some((a) => a.pr === p.number))))
  // 맡은 일은 열린 PR에서 읽는다. PR을 다 읽지 못했으면 「맡은 이 없음」도 모르는 것이다
  const lost = trusted.filter((p) => p.filesMissing && !shown.has(p.number)).length
  const unsure = prsAt === null || prsError !== null ? w('열린 PR을 받지 못해', 'Open PRs were not received')
    : lost ? w(`열린 PR ${lost}개의 바뀐 파일을 받지 못해`, `The changed files of ${lost} open PRs were not received`) : null
  const bar = (s) => { const c = s.spec.conditions; return c.total > 0 && w(`완료 조건 ${c.done}/${c.total}`, `conditions ${c.done}/${c.total}`) }
  const who = (s) => [...new Map(s.spec.agents.map((a) => {
    const c = chatOf(a.branch), name = a.name ? w(`${WHERE[a.where].ko} ${a.name}`, `${a.name} ${WHERE[a.where].en}`) : WHERE[a.where]
    return [`${a.where}${a.name}${c?.id}`, c ? join([name, w(`대화 「${cut(c.title, 40)}」${CHAT[c.state] ? `(${CHAT[c.state].ko})` : ''}`, `chat "${cut(c.title, 40)}"${CHAT[c.state] ? ` (${CHAT[c.state].en})` : ''}`)]) : name]
  })).values()]
  const still = (p) => stalled(p) && w(`${dayOf(touched(p))} 뒤로 바뀌지 않음`, `unchanged since ${dayOf(touched(p))}`)
  const behind = (p) => { const f = local.get(p.number)?.main; return !!f?.length && w(`main과 부딪힘: ${few(f).ko}`, `conflicts with main: ${few(f).en}`) }
  const specFiles = (s) => { const f = [...new Set(open(s).flatMap(own))]; return f.length ? f : s.spec.paths }
  const specRow = (s, facts) => ({ title: s.spec.title, area: area(s), sub: join([...facts, files(specFiles(s), open(s).some((p) => p.filesMissing))]), to: doc(s) })
  const prRow = (p) => ({ title: p.title, area: [], sub: join([same(`PR #${p.number}`), still(p), behind(p), p.draft && w('초안', 'draft'), p.ci ? CI[p.ci] : w('CI 받지 못함', 'CI not received'), p.auto && w('자동 합치기', 'auto-merge'), files(all(p), p.filesMissing)]), to: { kind: 'pr', url: p.url } })
  // PR 없는 일 (명세 135): 작업 폴더와 올린 브랜치
  const where = (x) => [...x.folders.map((f) => (f.chat ? w('앱 고치기 대화의 작업 폴더', 'an app repair chat’s folder') : w(`작업 폴더 ${f.name}`, `folder ${f.name}`))), ...(x.pushed ? [w('GitHub에 올림', 'pushed')] : [])]
  const about = (x) => (x.paths.length ? w(...['외', 'and'].map((more, i) => `${x.paths.slice(0, 2).map((p) => { const s = x.docs.find((d) => sameSpec(d.spec.file, p)); return s ? called(s.spec) : base(p) }).join(', ')}${x.paths.length > 2 ? ` ${more} ${x.paths.length - 2}${i ? ' more' : '개'}` : ''}`)) : w('명세 모름', 'spec not known'))
  const workRow = (x) => ({
    title: x.branch && x.branch !== 'main' ? x.branch : x.name.ko, area: x.docs[0] ? area(x.docs[0]) : [],
    sub: join([about(x), x.updated && w(`${stamp(x.updated).slice(5).replace('-', '/')}에 고침`, `changed ${stamp(x.updated).slice(5).replace('-', '/')}`), x.chat && w(`대화 「${cut(x.chat.title, 40)}」`, `chat "${cut(x.chat.title, 40)}"`), ...where(x), files(x.files)]),
    to: x.docs[0] ? doc(x.docs[0]) : x.pushed && repo ? { kind: 'pr', url: `${repo}/tree/${x.branch.split('/').map(encodeURIComponent).join('/')}` } : null,
  })
  /** 승인한 명세를 PR 없이 이미 만드는 일이 있으면 그 줄에 알린다 */
  const begun = (s) => { const xs = going.filter((x) => x.builds.some((p) => sameSpec(p, s.spec.file))); return xs.length > 0 && w(`PR 없이 하는 중: ${xs.map((x) => x.name.ko).join(', ')}`, `in progress without a PR: ${xs.map((x) => x.name.en).join(', ')}`) }

  const workNote = work === null ? workLost(workWhy)
    : join([
      work?.asOf && join([w(`${stamp(work.asOf)}에 모은 것입니다.`, `Collected at ${stamp(work.asOf)}.`), workNow(workWhy)], ' '),
w('이 컴퓨터의 작업 폴더와 GitHub에 올린 브랜치에서 찾았습니다.', 'Found in the work folders of this computer and the branches on GitHub.'),
      work?.missed && w(`작업 폴더 ${work.missed}개는 읽지 못했습니다.`, `${work.missed} folders could not be read.`),
      prsAt === null && w('열린 PR을 받지 못해 PR이 있는 일도 섞여 있습니다.', 'Open PRs were not received, so some of these may have one.')], ' ')

  // 겹치는 파일: 합쳐 보아 부딪힌 것만. 합쳐 볼 수 없는 것(받지 못한 커밋 · 아직 고친 파일이 없는 명세)은 고칠 파일이 같으면 그렇다고 적는다
  const works = [
    ...trusted.map((p) => { const s = live.find((x) => x.spec.agents.some((a) => a.pr === p.number)); return { key: `pr:${p.number}`, name: same(`PR #${p.number}${s ? ` ${called(s.spec)}` : ''}`), files: own(p), started: local.get(p.number)?.started } }),
    ...going.map((x) => ({ key: x.key, name: x.name, files: x.files.filter((f) => !isDoc(f)), started: x.started })),
    ...[...held, ...writing].filter((s) => !open(s).some((p) => own(p).length) && !begun(s)).map((s) => ({ key: null, name: same(called(s.spec)), files: s.spec.paths })),
  ]
  const byKey = new Map(works.map((x) => [x.key, x])), checked = new Set(work?.checked), broken = new Set(work?.failed.map(([a, b]) => `${a}\0${b}`))
  const known = (a, b) => checked.has(a.key) && checked.has(b.key) && !broken.has(`${a.key}\0${b.key}`) && !broken.has(`${b.key}\0${a.key}`)
  /** 파일마다 pair = 서로 부딪히는 일, main = main과 부딪히는 일, maybe = 고칠 파일이 같지만 합쳐 보지 못한 일 */
  const hits = new Map(), hit = (file, how, xs) => { const h = hits.get(file) ?? { pair: new Set(), main: new Set(), maybe: new Set() }; for (const x of xs) h[how].add(x); hits.set(file, h) }
  for (const l of work?.list ?? []) { const x = byKey.get(l.key); if (x) for (const f of l.main ?? []) hit(f, 'main', [x]) }
  for (const c of work?.pairs ?? []) { const a = byKey.get(c.a), b = byKey.get(c.b); if (a && b) for (const f of c.files) hit(f, 'pair', [a, b]) }
  // 모으지 못했으면(null) 합쳐 보지 못한 줄을 쏟지 않고 「모름」이라고 한다
  if (work !== null) for (const c of clashes(works)) { const xs = c.works.filter((x) => c.works.some((y) => y !== x && !known(x, y))); if (xs.length > 1) hit(c.file, 'maybe', xs) }
  /** 나중에 시작한 쪽이 맞춘다. 시작한 때를 모르는 일이 있으면 적지 않는다 */
  const late = (xs) => { const x = xs.length && xs.every((v) => v.started) ? xs.reduce((a, b) => (b.started > a.started ? b : a)) : null; return x && w(`맞출 쪽: ${x.name.ko}`, `to adapt: ${x.name.en}`) }
  const names = (xs) => join(xs.map((x) => x.name)), listed = (xs) => join(xs.map((x) => x.name), ', ')
  const clash = [...hits].map(([file, h]) => { const pair = [...h.pair], main = [...h.main]; return { file, pair, main, maybe: [...h.maybe].filter((x) => !h.pair.has(x)) } })
    .map((c) => ({ ...c, rank: c.pair.length ? 0 : c.main.length ? 1 : 2, size: c.pair.length + c.main.length + c.maybe.length }))
    .sort((a, b) => a.rank - b.rank || Number(a.file.endsWith('/')) - Number(b.file.endsWith('/')) || b.size - a.size || (a.file < b.file ? -1 : 1))
    .map(({ file, pair, main, maybe }) => ({ title: file, area: [], to: null, sub: join([
      late(pair), pair.length > 0 && names(pair), main.length > 0 && w(`main과 부딪힘: ${listed(main).ko}`, `conflicts with main: ${listed(main).en}`),
      ...(maybe.length ? [names(maybe), !!work && w('고칠 파일이 같음, 합쳐 보지 못함', 'same file, not test-merged')] : []),
    ]) }))

  // 사용자 차례
  const approve = specs.filter((s) => s.spec.state === '승인 기다림')
  const todos = openTodos(todo, specs.map((s) => s.spec))
  const waitsFor = (x) => [...x.waits.map((v) => w(v, v)), ...x.questions.filter((q) => !q.answer).map((q) => w(`「정할 것」의 답: ${q.text}`, `the answer to: ${q.text}`))]
  const source = (s) => w(`${s.spec.kind === 'goal' ? '목표' : '명세'} · ${s.spec.short ?? cut(s.spec.title, 40)}`, `${s.spec.kind === 'goal' ? 'goal' : 'spec'} · ${s.spec.short ?? cut(s.spec.title, 40)}`)
  const ask = (id, q, from, to) => ({ id, title: q.text, background: q.background, options: q.options, ...(q.multi && { multi: true }), ...(q.recommended && { recommended: q.recommended }), ...(q.talk && { talk: true }), source: from, to })
  const questions = [
    // 일이 멈춘 물음이 먼저: 대화가 남긴 것, 진행 중인 명세의 것, 할 일의 것, 나머지. 승인한 명세의 「내가 읽을 것」 물음(번호 없음)은 승인할 때 답한 것이다
    ...specs.flatMap((s) => specAsks(s.spec).map(({ id, q }) => ({ first: s.spec.state === '진행 중', q: ask(id, q, source(s), doc(s)) }))),
    // 맡은 대화가 물었지만 아직 합치지 않은 물음: 구현이 멈춰 있어 먼저다
    ...specs.flatMap((s) => branchAsks(s.spec, s.branches ?? []).map(({ id, q, from }) => ({ first: true, q: { ...ask(id, q, source(s), doc(s)), from } }))),
    ...todoAsks(todos).map(({ id, item, q }) => ({ first: todos.next.includes(item), q: ask(id, q, w(`할 일 · ${item.title}`, `to-do · ${item.title}`), { kind: 'todo', id: item.id }) })),
  ].sort((a, b) => Number(b.first) - Number(a.first)).map((x) => x.q)
  const chatAsks = (chats ?? []).filter((c) => c.question).map((c) => ({ title: cut(c.question.replace(/\s+/g, ' ').trim(), 160), area: [], sub: w(`대화 「${cut(c.title, 40)}」 · 일이 멈춰 있음`, `chat "${cut(c.title, 40)}" · stopped until you answer`), to: { kind: 'chat', id: c.id } }))
  const check = specs.filter((s) => s.spec.checks.length > 0), checks = check.reduce((n, s) => n + s.spec.checks.length, 0)
  const from = (s) => s.where ?? w('main', 'main')
  const checkRow = (s) => { const c = s.spec.checks; return c.length > 1
    ? { title: s.spec.title, area: area(s), sub: w(`확인할 것 ${c.length}`, `${c.length} to check`), to: doc(s) }
    : { title: c[0].text, area: area(s), sub: w(`${called(s.spec)} · ${c[0].id}`, `${s.spec.number === null ? called(s.spec) : `spec ${s.spec.number}`} · ${c[0].id}`), to: doc(s) } }

  // 시작할 수 있는 일 · 기다리는 일
  const ready = todos.next.filter((x) => !waitsFor(x).length), waiting = todos.next.filter((x) => waitsFor(x).length), approved = state('승인함')
  const todoRow = (x, sub = same('')) => ({ title: x.title, area: [], sub, to: { kind: 'todo', id: x.id } })
  const group = (id, name, rows, { note = null, count = rows.length, unit = null } = {}) => ({ id, name, note, count, unit, rows })
  /** 맡은 이가 없다고 말하는 갈래: 모르면 줄 대신 까닭을 보인다 */
  const unclaimed = (id, name, list, row, o) => (unsure && list.length ? { ...group(id, name, [], { note: w(`${unsure.ko} 이 명세 ${list.length}개를 누가 맡았는지 모릅니다. 새로 맡기 전에 GitHub에서 열린 PR을 봅니다.`, `${unsure.en}, so it is not known who holds these ${list.length} specs. Check the open PRs on GitHub before you take one.`) }), unknown: true } : group(id, name, list.map(row), o))
  const section = (id, name, note, groups) => ({ id, name, note, count: groups.filter((g) => g.id !== 'clash').reduce((n, g) => n + g.count, 0), groups })
  return {
    at, mainAt, version, prs: { at: prsAt, error: prsError }, chats: chats !== null,
    sections: [
      section('doing', w('하는 중', 'In progress'), w('겹치는 일을 새로 시작하지 않습니다.', 'Do not start work that overlaps with these.'), [
        group('building', w('만드는 명세', 'Specs being built'), held.map((s) => specRow(s, [bar(s), same(s.spec.agents.map((a) => `PR #${a.pr}`).join(' ')), ...open(s).filter(stalled).slice(0, 1).map(still), ...who(s)]))),
        group('writing', w('쓰는 명세', 'Specs being written'), writing.map((s) => specRow(s, [s.from ? join([w('초안', 'draft'), from(s)]) : w('작성 중', 'drafting')]))),
        group('loose', w('명세 없이 열린 PR', 'Open PRs without a spec'), [
          ...loose.filter((p) => !stalled(p)).map(prRow),
          // 저장소가 공개라 누구나 PR을 연다: 남의 제목은 에이전트가 받는 글에 넣지 않는다
          ...(others ? [{ title: `다른 계정이 연 PR ${others}개`, area: [], sub: w('제목은 여기에 적지 않습니다. GitHub에서 봅니다', 'titles are not shown here; see GitHub'), to: repo && { kind: 'pr', url: `${repo}/pulls` } }] : []),
        ], { count: loose.filter((p) => !stalled(p)).length + others }),
        { ...group('work', w('PR 없는 일', 'Work without a PR'), going.map(workRow), { note: workNote }), ...(!going.length && (work === null || work?.missed) && { unknown: true }) },
        { ...group('clash', w('겹치는 파일', 'Overlapping files'), clash, { note: work === null ? workNote : w('그대로 합치면 부딪힙니다. 나중에 시작한 쪽이 맞춥니다.', 'These conflict when merged as they are. The work that started later adapts.') }), ...(work === null && { unknown: true }) },
      ]),
      section('turn', w('사용자 차례', "User's turn"), w('사용자가 답하기 전에는 이 일을 시작하지 않습니다.', 'Do not start these before the user answers.'), [
        group('approve', w('승인할 글', 'To approve'), approve.map((s) => ({ title: s.spec.title, area: area(s), sub: join([s.spec.kind === 'goal' ? w('목표', 'goal') : w('명세', 'spec'), s.from && from(s), s.spec.changedSections.length > 0 && w('승인한 뒤 바뀜', 'changed after approval')]), to: doc(s) }))),
        group('ask', w('정할 것', 'To decide'), [...chatAsks, ...questions.map((q) => ({ title: q.title, area: [], sub: q.source, to: { kind: 'ask', id: q.id } }))]),
        group('check', w('확인할 것', 'To check'), check.map(checkRow), { count: checks, unit: w('명세', 'specs') }),
        group('revisit', w('다시 볼 명세', 'Specs to look at again'), kept.filter((s) => s.revisit.due).map(revisitRow), { note: w('다시 볼 때가 되었습니다. 지금 할지 사용자에게 묻습니다.', 'Their time has come. Ask the user whether to do them now.') }),
        group('mine', w('사용자가 할 일', "User's to-dos"), todos.mine.map((x) => todoRow(x, w('에이전트가 대신할 수 없음', 'agents cannot do it')))),
      ]),
      section('ready', w('시작할 수 있는 일', 'Ready to start'), w('맡으면 명세 줄이 든 초안 PR을 먼저 엽니다.', 'Open a draft PR with the spec line first.'), [
        unclaimed('resume', w('이어받을 명세', 'Specs to take over'), free, (s) => specRow(s, [bar(s), begun(s)]), { note: w('시작했지만 지금 맡은 에이전트도 열린 PR도 없습니다.', 'Started, but no agent or open PR has it now.') }),
        unclaimed('approved', w('승인한 명세', 'Approved specs'), approved, (s) => ({ title: s.spec.title, area: area(s), sub: join([begun(s)]), to: doc(s) })),
        ...(feedback === null ? [] : [group('feedback', w('피드백', 'Feedback'), feedback > 0 ? [{ title: `에이전트 차례인 피드백 ${feedback}개`, area: [], sub: w('피드백 화면에서 하나씩 맡음', 'taken one at a time on the feedback screen'), to: { kind: 'feedback' } }] : [], { count: feedback })]),
        group('todo', w('할 일', 'To-dos'), ready.map((x) => todoRow(x))),
      ]),
      section('waiting', w('기다리는 일', 'Waiting'), w('앞의 일이 끝나거나 답이 오면 시작합니다.', 'Starts when the earlier work ends or the answer comes.'), [
        group('blocked', w('할 일', 'To-dos'), waiting.map((x) => todoRow(x, join(waitsFor(x))))),
        group('kept', w('나중에 볼 명세', 'Specs kept for later'), kept.filter((s) => !s.revisit.due).map(revisitRow), { note: w('날짜나 PR로 시작하는 때는 앱이 알립니다. 말로 적은 때가 되었으면 중앙 대화가 지금 할지 사용자에게 묻습니다.', 'The app tells the user when a date or PR comes. When a time written in words has come, Central asks the user whether to do it now.') }),
        group('stalled', w('멈춘 PR', 'Stalled PRs'), stopped.map(prRow), { note: w('사흘 넘게 바뀌지 않았거나, main과 부딪히는데 맞출 대화가 없는 PR입니다. 이어서 할지 먼저 봅니다.', 'Unchanged for over three days, or in conflict with main with no conversation to fix it. First decide whether to continue.') }),
        group('idle', w('멈춘 일', 'Stalled work'), loners.filter((x) => x.idle).map(workRow), { note: w('사흘 넘게 고치지 않았고 PR도 없는 일입니다.', 'Unchanged for over three days, with no PR.') }),
      ]),
      section('merged', w('최근 합친 것', 'Merged recently'), null, [group('merged', w('', ''), merged.slice(0, STATUS_ROWS).map((p) => ({ title: p.title.replace(/\s*\(#\d+\)$/, ''), area: [], sub: same(`PR #${p.number} · ${p.date}`), to: repo && { kind: 'pr', url: `${repo}/pull/${p.number}` } })))]),
    ],
    later: todos.later.length,
    todos: { mine: todos.mine.map(shape), next: todos.next.map(shape), later: todos.later.map(shape) },
    questions,
    unread: todo.unread,
  }
  function shape(x) { return { id: x.id, number: x.number, title: x.title, body: x.body, waits: waitsFor(x) } }
}

/** 앞서 모은 것을 보일 때, 지금 것은 어떤지 */
function workNow(why) {
  if (why === 'collecting') return w('지금 것은 모으는 중입니다.', 'The current state is still being collected.')
  if (why === 'stopped') return w('지금 것은 시간 안에 다 견주지 못했습니다.', 'The current state could not all be compared in time.')
  return w('지금 것은 읽지 못했습니다.', 'The current state could not be read.')
}
/** 하는 일이 「모름」인 까닭 (12/27). collecting = 앱이 아직 모으는 중, stopped = 앱이 모으다 한도를 넘김, cut = 앱 없이 모으다 때가 지남, 없으면 읽기 실패 */
function workLost(why) {
  if (why === 'stopped') return w('앱이 작업 폴더와 브랜치를 시간 안에 다 견주지 못했습니다. 1분 뒤 다시 물으면 견준 데서 이어서 모읍니다.', 'The app could not compare all the work folders and branches in time. Ask again after a minute and it goes on from where it stopped.')
  if (why === 'collecting') return w('앱이 작업 폴더와 브랜치를 아직 모으는 중입니다. 잠시 뒤 다시 봅니다.', 'The app is still collecting the work folders and branches. Look again shortly.')
  if (why === 'cut') return w('작업 폴더와 브랜치를 시간 안에 다 견주지 못했습니다. 덜 본 결과에는 이미 합친 일이 섞여 있어 보이지 않습니다. 앱을 켜 두면 앱이 끝까지 모읍니다.', 'The work folders and branches could not all be compared in time. The partial result is not shown because it mixes in work that is already merged. With the app running, the app collects all of it.')
  return w('작업 폴더와 브랜치를 읽지 못했습니다.', 'The work folders and branches could not be read.')
}
/** 그래서 견주지 못한 것까지 적은 글 */
export const workUncompared = (why) => join([workLost(why), w('PR 없는 일과는 견주지 못했습니다.', 'Work without a PR was not compared.')], ' ')

// ---------- 명세를 맡기 전에 ----------
/**
 * 맡으려는 명세의 「건드릴 영역」과 하는 일의 파일을 견준다 (명세 135). 알리기만 하고 막지 않는다.
 * mine = 이 명세를 이미 맡은 일, rows = 겹치는 일과 그 파일. 멈춘 일은 견주지 않는다
 */
export function specOverlaps(spec, { specs = [], prs, work = null, chats = null, at }) {
  const extra = new Map((work?.list ?? []).filter((x) => x.pr !== null && x.folders.length).map((x) => [x.pr, x.files]))
  const all = [
    ...prs.filter((p) => p.trusted).map((p) => ({ name: same(`PR #${p.number} ${cut(p.title, 40)}`), files: [...new Set([...p.files, ...(extra.get(p.number) ?? [])])], mine: spec.agents.some((a) => a.pr === p.number) })),
    ...looseWorks({ work, specs, chats, at }).filter((x) => !x.idle).map((x) => ({ name: x.name, files: x.files, mine: x.builds.some((p) => sameSpec(p, spec.file)) })),
  ]
  const hit = (f) => spec.paths.some((p) => (p.endsWith('/') ? f.startsWith(p) : f === p))
  return { mine: all.filter((x) => x.mine).map((x) => x.name), rows: all.filter((x) => !x.mine).map((x) => ({ name: x.name, files: x.files.filter(hit) })).filter((x) => x.files.length) }
}
/** 그 결과를 에이전트에게 주는 글 */
export function specOverlapText(spec, { mine, rows }) {
  return [
    `# ${spec.title}`, '', `상태: ${spec.state ?? '설계 참고'} · \`${spec.file}\``,
    ...(mine.length ? [`이미 맡은 일: ${mine.map((x) => x.ko).join(', ')}`] : []), '',
    `## 건드릴 영역과 겹치는 하는 일 (${rows.length})`,
    ...(!spec.paths.length ? ['이 명세의 「건드릴 영역」에 파일이 적혀 있지 않아 견주지 못했습니다.']
      : rows.length ? ['겹치지 않는 조각부터 하거나, 앞의 일이 합쳐진 뒤에 합니다.', ...rows.map((x) => `- ${x.name.ko}: ${x.files.join(', ')}`)] : ['없음']),
  ].join('\n')
}

// ---------- 파일을 고치기 전에 ----------
/** 저장소 경로를 git이 적는 꼴로. 맨 위 폴더(`.` · `./` · `/`)는 '', 저장소 밖(`/a` · `../a`)이나 `*`가 든 것은 null */
function repoPath(p) {
  const out = []
  if ((p.startsWith('/') && /[^/.]/.test(p)) || p.includes('*')) return null
  for (const x of p.split('/')) if (x === '..') { if (!out.pop()) return null } else if (x && x !== '.') out.push(x)
  return out.join('/')
}
/**
 * 이 파일들을 고치는 다른 일 (12/27): 열린 PR, 작업 폴더의 커밋하지 않은 고침, 올린 브랜치. 알리기만 하고 막지 않는다.
 * 사흘 넘게 멈춘 일과 다른 계정의 PR은 수만 센다. 폴더를 주면 그 아래의 파일과, 맨 위 폴더(`.` · `/`)를 주면 모든 파일과 견준다
 */
export function fileWorks(files, { prs, work = null, workWhy, chats = null, at, prsAt = null, prsError = null, not }) {
  const asked = files.map((p) => ({ p, at: repoPath(p) })), paths = asked.flatMap((x) => x.at ?? []), bad = asked.filter((x) => x.at === null).map((x) => x.p)
  const hit = (list) => list.filter((f) => paths.some((p) => p === '' || f === p || f.startsWith(`${p}/`)))
  const extra = new Map((work?.list ?? []).filter((x) => x.pr !== null).map((x) => [x.pr, x])), chatOf = (branch) => chats?.find((c) => c.branch === branch)
  // 에이전트가 사용자에게 그대로 옮길 수 있는 대화 링크다
  const link = (c) => `[${cut(c.title, 40).replace(/[\\[\]]/g, '\\$&')}](#/agent/${c.id})`
  const named = (name, chat) => (chat ? join([name, w(`대화 ${link(chat)}`, `chat ${link(chat)}`)]) : name)
  const mine = prs.filter((p) => p.trusted && p.branch !== not)
  const all = [
    ...mine.map((p) => {
      const x = extra.get(p.number), chat = chatOf(p.branch), last = x?.folders.length && x.updated && x.updated > p.updatedAt ? x.updated : p.updatedAt
      return { name: named(same(`PR #${p.number} ${cut(p.title, 40)}`), chat), files: hit([...new Set([...p.files, ...(x?.folders.length ? x.files : [])])]), idle: !chat?.live && Date.parse(at) - Date.parse(last) >= STALLED_DAYS * 86_400_000 }
    }),
    ...looseWorks({ work, specs: [], chats, at }).filter((x) => x.branch === null || x.branch !== not).map((x) => ({ name: named(x.name, x.chat), files: hit(x.files), idle: x.idle })),
  ].filter((x) => x.files.length)
  const lost = mine.filter((p) => p.filesMissing).length
  const gaps = [
    ...(bad.length ? [w(`저장소 안의 경로가 아니라서 견주지 못했습니다: ${bad.join(', ')}`, `Not compared, because these are not paths in the repository: ${bad.join(', ')}`)] : []),
    ...(prsAt === null ? [w('열린 PR을 받지 못해 견주지 못했습니다.', 'Open PRs were not received, so they were not compared.')] : prsError ? [w(`열린 PR은 ${stamp(prsAt)}에 받은 것입니다.`, `The open PRs are from ${stamp(prsAt)}.`)] : []),
    ...(lost ? [w(`열린 PR ${lost}개는 바뀐 파일을 받지 못했습니다.`, `The changed files of ${lost} open PRs were not received.`)] : []),
    ...(work === null ? [workUncompared(workWhy)] : []),
    ...(work?.asOf ? [join([w(`PR 없는 일은 ${stamp(work.asOf)}에 모은 것입니다.`, `Work without a PR was collected at ${stamp(work.asOf)}.`), workNow(workWhy)], ' ')] : []),
    ...(work?.missed ? [w(`작업 폴더 ${work.missed}개는 읽지 못했습니다.`, `${work.missed} folders could not be read.`)] : []),
  ]
  return { rows: all.filter((x) => !x.idle).map(({ name, files: f }) => ({ name, files: f })), idle: all.filter((x) => x.idle).length, others: prs.filter((p) => !p.trusted && hit(p.files).length).length, gaps }
}
/** 그 결과를 에이전트에게 주는 글. max = 줄 수 */
export function fileWorksText(files, { rows, idle, others, gaps }, max = Infinity) {
  return [
    `## 이 파일을 고치는 다른 일 (${rows.length})`, `찾은 파일: ${files.map((p) => (repoPath(p) === '' ? '저장소 전체' : p)).join(', ')}`,
    ...(rows.length ? rows.slice(0, max).map((x) => `- ${x.name.ko}: ${x.files.length > 1 ? few(x.files).ko : x.files[0]}`) : ['없음']),
    ...(rows.length > max ? [`외 ${rows.length - max}개`] : []),
    ...(idle ? [`사흘 넘게 멈춘 일 ${idle}개도 이 파일을 고쳤습니다.`] : []),
    ...(others ? [`다른 계정이 연 PR ${others}개도 이 파일을 고칩니다.`] : []),
    ...gaps.map((g) => g.ko),
  ].join('\n')
}

// ---------- 에이전트가 받는 글 ----------
/** 화면의 한 줄과 같은 글: 제목 (영역 · 설명). short면 길이를 줄인다. 겹치는 파일의 경로는 자르지 않는다 */
export const statusLine = (r, short = false) => {
  const title = short && r.to ? cut(r.title, TITLE_MAX) : r.title, sub = [...r.area, r.sub.ko].filter(Boolean).join(' · ')
  return `- ${title}${sub ? ` (${short ? cut(sub, Math.max(40, LINE_MAX - title.length)) : sub})` : ''}`
}
/** 할 일 파일에서 읽지 못한 줄을 알리는 글 */
export const unreadNote = (s) => (s.unread.length ? w(`${TODO_FILE}에서 읽지 못한 줄 ${s.unread.length}개: 「${cut(s.unread[0], 40)}」${s.unread.length > 1 ? ' 등' : ''}. 갈래 이름은 ${Object.keys(TODO_PARTS).join(' · ')}만 쓴다.`,
  `${s.unread.length} lines of ${TODO_FILE} were not read, such as "${cut(s.unread[0], 40)}". Use only these section names: ${Object.keys(TODO_PARTS).join(', ')}.`) : null)
const stamp = (iso) => new Date(iso).toLocaleString('sv-SE', { hour12: false }).slice(0, 16)
const COMMAND = 'pnpm agent:dev-status'

/** 이름으로 고를 수 있는 갈래들 */
export const statusNames = (s) => [...new Set([...s.sections.flatMap((x) => [x.name.ko, ...x.groups.map((g) => g.name.ko)]), '나중에'])].filter(Boolean)

/** 에이전트가 받는 글. only = 갈래 이름이면 그 갈래의 줄을 모두 준다. 없는 이름이면 null */
export function devStatusText(s, only = null) {
  const limit = only ? Infinity : STATUS_ROWS, name = only?.replace(/[「」]/g, '').trim()
  const head = [
    `# 개발 현황`, '',
    [s.version && `공개판 ${s.version}`, `모은 때 ${stamp(s.at)}`, s.mainAt && `main을 받은 때 ${stamp(s.mainAt)}`].filter(Boolean).join(' · '),
    ...(s.chats ? [] : ['앱 없이 모음: 대화와 그 물음은 빠짐']),
    ...(s.prs.error ? [`GitHub의 열린 PR을 받지 못함: ${s.prs.error}${s.prs.at ? ` — 아래는 ${stamp(s.prs.at)}에 받은 값` : ' — 열린 PR은 빠짐'}`] : []),
    ...(unreadNote(s) ? [unreadNote(s).ko] : []),
  ]
  const groupText = (g) => [
    ...(g.name.ko ? ['', `### ${g.name.ko} (${g.unknown ? '모름' : g.count})`] : []), ...(g.note ? [g.note.ko] : []), ...g.rows.slice(0, limit).map((r) => statusLine(r, !only)),
    ...(g.rows.length > limit ? [`외 ${g.unit ? `${g.unit.ko} ` : ''}${g.rows.length - limit}개: \`${COMMAND} ${g.name.ko.includes(' ') ? `"${g.name.ko}"` : g.name.ko}\``] : []),
  ]
  const out = [...head]
  if (name === '나중에' || name === '나중에 할 것') return [...out, '', `## 나중에 (${s.later})`, ...s.todos.later.map((x) => `- ${x.title}`)].join('\n')
  let found = !name
  for (const x of s.sections) {
    const groups = x.groups.filter((g) => (g.rows.length || g.unknown) && (!name || x.name.ko === name || g.name.ko === name))
    if (name && x.name.ko !== name && !x.groups.some((g) => g.name.ko === name)) continue
    found = true
    out.push('', `## ${x.name.ko} (${x.count})`, ...(x.note ? [x.note.ko] : []), ...(groups.length ? groups.flatMap(groupText) : ['없음']))
  }
  if (!found) return null
  if (!name) out.push('', `나중에 할 것 ${s.later}개와 할 일의 자세한 글은 ${TODO_FILE}에, 명세는 .agents/specs/에 있다. 갈래 하나를 모두 보려면 \`${COMMAND} <갈래 이름>\`.`)
  return out.join('\n')
}
