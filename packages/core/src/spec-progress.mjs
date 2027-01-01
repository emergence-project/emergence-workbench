/**
 * 승인한 명세가 구현까지 가는 동안의 것을 읽는 함수 (명세 133 PR 7): 「진행」의 줄, 「판단」 칸, 맡은 브랜치에만 있는 물음과 판단.
 * spec-doc.mjs와 같이 글과 PR 목록만 받는다. 수는 여기서 세고 글에 적지 않는다. 글의 꼴은 .agents/specs/README.md에 있다. 타입은 spec-progress.d.mts.
 */
import { changedAfterApproval, DOC_PR, questionLines, sameSpec, specFrontMatter, specLinkOf, specPrs, specSection, sumOf, unfenced } from './spec-doc.mjs'

// ---------- PR과 단위를 명세에 잇기 ----------
/**
 * 제목과 합친 커밋의 글이 제 명세와 단위라고 적은 줄: 줄 끝의 「… (spec 133, PR 2b)」, 줄 머리의 「Spec 127, PR 2: …」 · 「Spec: <경로>, PR 4」. 문장 속의 말(「명세 26 PR 4 뒤에 고친다」)은 다른 일을 가리킬 수 있어 읽지 않는다.
 * 합친 커밋에는 PR 설명의 `명세:` 줄이 남지 않는다
 */
function saidUnits(text) {
  return text.split(/\r?\n/).flatMap((l) => {
    const m = /(?:^|\s)\((?:명세|spec)\s+(\d+)\s*[,·]?\s+PR\s+(\d+[a-z]?)\)\.?(?:\s*\(#\d+\))?\s*$/i.exec(l) ?? /^\s*(?:[-*]\s+)?(?:명세|Spec)\s+(\d+)\s*[,·]?\s+PR\s+(\d+[a-z]?)(?=[.:]|\s*\(|\s*$)/.exec(l)
    if (m) return [{ number: m[1], file: null, unit: m[2] }]
    const f = /^\s*(?:[-*]\s+)?Spec:\s*`?(\.agents\/specs\/[^\s`,]+\.md)`?\s*,\s*PR\s+(\d+[a-z]?)(?![\p{L}\d])/u.exec(l)
    return f ? [{ number: null, file: f[1], unit: f[2] }] : []
  })
}
/** 글에 단위를 적은 줄: 「- PR 2a: 이름. 글」 · 「- PR 2a(이름): #1509」. pr = 끝낸 단위에 적어 둔 PR. 「PR 5 뒤에 고친다」처럼 단위를 말하기만 하는 줄이면 null */
export function unitLine(l) {
  const m = /^(?:[-*]|\d+\.)[ \t]+(?:\*\*)?PR[ \t]+(\d+[a-z]?)(?=[ \t]*(?::|\([^()]+\)))(.*)$/.exec(l), pr = m && /^(?:\s*\([^()]*\))?:\s*#(\d+)/.exec(m[2])?.[1]
  return m && { id: m[1], rest: m[2], pr: pr ? Number(pr) : null }
}
const numberOf = (f) => /\/(\d+)-[^/]*$/.exec(f)?.[1]
/**
 * 이 PR이 맡은 이 명세의 단위 (「2b」). PR 하나는 단위 하나라 하나이거나, 적지 않았으면 빈 목록이다. `명세:` 줄의 첫 단위, 제목, 합친 커밋 글의 마지막 단위 차례로 보고, 합친 PR은 제목이 맨 먼저다: 쌓아 올린 브랜치의 글에는 앞 단위도 있다.
 * 열린 PR은 설명의 `명세:` 줄과 제목만 본다: 설명은 다른 명세도 말한다. 합친 커밋의 글은 그 PR이 명세 파일을 고쳤을 때만 본다 (linkSpecPrs)
 */
export function prUnits(p, file) {
  const merged = p.state === 'merged', said = !merged || p.files.some((f) => sameSpec(f, file))
  const line = said && specLinkOf(p.body ?? ''), own = line && sameSpec(line.spec, file) ? /\bPR\s+(\d+[a-z]?)(?![A-Za-z\d])/.exec(line.unit ?? '')?.[1] : undefined
  const last = (text) => saidUnits(text).filter((x) => (x.file ? sameSpec(x.file, file) : x.number === numberOf(file))).at(-1)?.unit
  const titled = last(p.title ?? ''), unit = (merged ? titled ?? own : own ?? titled) ?? (merged && said ? last(p.body ?? '') : undefined)
  return unit ? [unit] : []
}

/**
 * PR을 명세 파일에 잇는다. 설명의 `명세:` 줄이 있으면 그 명세 하나를 맡은 PR이고(claim), 없으면 제목 끝의 「(명세 92 PR 1)」을 본다. 합친 PR은 제목이 말하는 명세가 그 줄보다 먼저다. 합친 PR의 커밋 본문은 그 PR이 그 명세 파일을 고쳤거나 명세의 단위 줄에 번호가 있을 때만 근거다.
 * files = 있는 명세 파일들: 번호가 같은 명세가 둘이면 어느 것인지 몰라 잇지 않는다. texts = main의 글들: 명세가 단위 줄에 적어 둔 합친 PR도 잇는다
 */
export function linkSpecPrs(prs, files, texts = new Map()) {
  const by = new Map(), listed = new Map()
  for (const f of files) for (const l of unfenced(texts.get(f) ?? '')) { const n = unitLine(l)?.pr; if (n) listed.set(n, [...(listed.get(n) ?? []), f]) }
  for (const f of files) { const n = numberOf(f); if (n) by.set(n, by.has(n) ? null : f) }
  return prs.map((p) => {
    const merged = p.state === 'merged', names = (merged && listed.get(p.number)) || [], line = specLinkOf(p.body ?? '')
    // 뭉친 커밋의 본문에는 그 아래에 쌓은 앞 PR의 줄도 실려 온다: 그 명세의 글을 고쳤거나 단위 줄에 번호가 적힌 PR의 것만 믿는다
    const backed = (f) => [...p.files, ...names].some((x) => sameSpec(x, f))
    const at = (text) => saidUnits(text).map((x) => x.file ?? by.get(x.number)).filter(Boolean)
    const titled = [by.get(/\(명세 (\d+)(?=[ )·])/.exec(p.title ?? '')?.[1]), ...(merged ? at(p.title ?? '') : [])].filter(Boolean)
    if (line && (!merged || backed(line.spec))) return { ...p, claim: (merged && titled[0]) || line.spec }
    const found = [...new Set([...titled, ...(merged ? [...at(p.body ?? '').filter(backed), ...names] : [])])]
    return found.length ? { ...p, specs: [...(p.specs ?? []), ...found] } : p
  })
}
/** `git log --name-status`의 파일 줄: 바뀐 파일(옮긴 것은 새 자리)과 새로 더한 파일 */
export function nameStatus(text) {
  const rows = text.split('\n').filter(Boolean).map((l) => l.split('\t'))
  return { files: rows.map((r) => r.at(-1)), adds: rows.filter((r) => r[0] === 'A').map((r) => r.at(-1)) }
}

// ---------- 진행 ----------
const NAME_MAX = 80
const plain = (s) => s.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*/g, '').replace(/`([^`]*)`/g, '$1').replace(/\s+/g, ' ').trim()
const cut = (s) => (s.length > NAME_MAX ? `${s.slice(0, NAME_MAX - 1)}…` : s)
const clip = (s) => (s.length > 160 ? `${s.slice(0, 159)}…` : s)

/** 단위 뒤의 글에서 짧은 이름: 「(이름)」이 있으면 그것, 없으면 첫 문장 */
function unitName(rest) {
  const s = plain(rest), named = /^\(([^()]+)\)/.exec(s)?.[1]
  const first = named ?? s.replace(/^[.:,\s]+/, '').split(/[.:](?=\s|$)/)[0]
  return first.trim() ? cut(first.trim()) : null
}

/** 단위의 할 일: 이름 뒤에 더 적은 글. 이름이 전부면 null */
function unitPlan(rest, name, whole) {
  const all = plain(rest).replace(/^\s*\([^()]+\)/, '').replace(/^[.:,\s]+/, '')
  const more = (name && all.startsWith(name) ? all.slice(name.length) : all).replace(/^[.:,\s]+/, '')
  return more ? (whole ? more : clip(more)) : null
}

/** 글에 적힌 단위: 맨 앞 수준의 「- PR 2a: …」 · 「- PR 2a(이름) …」 줄. 같은 단위를 여러 번 적었으면 첫 줄이고, 「건드릴 영역」의 줄은 파일 목록이라 이름으로 쓰지 않는다. 「하지 않을 것」은 읽지 않는다. whole = 할 일을 자르지 않는다 (글이 바뀌었는지 견줄 때) */
export function writtenUnits(text, whole = false) {
  const out = new Map()
  let part = ''
  for (const l of unfenced(specFrontMatter(text).body)) {
    part = (/^\*\*([^*]+?)(?:\s*\([^)]*\))?\.\*\*/.exec(l) ?? /^#{2,6}[ \t]+(?:\d+\.[ \t]*)?(.+?)\.?[ \t]*$/.exec(l))?.[1] ?? part
    const u = unitLine(l)
    if (!u || part === '하지 않을 것') continue
    const had = out.get(u.id) ?? { id: u.id, name: null, plan: null, prs: [] }
    had.name ??= part === '건드릴 영역' ? null : unitName(u.rest)
    // 할 일: 이름 뒤에 더 적은 글. 이름이 전부면 비운다
    if (part !== '건드릴 영역') had.plan ??= unitPlan(u.rest, had.name, whole)
    if (u.pr) had.prs.push(u.pr)
    out.set(u.id, had)
  }
  return [...out.values()]
}

// 칸의 이름은 제목 · 굵은 글씨 · 쌍점일 때만이고, 목록 줄이면 굵은 글씨일 때만이다: 「After a merge …」로 시작하는 문장은 칸이 아니다
const DID_NAME = '(?:변경(?: ?사항)?|한 일|After)'
const DID = new RegExp(`^\\s*(?:(?:[-*]\\s+)?\\*\\*${DID_NAME}[.:]?\\*\\*[.:]?|${DID_NAME}:|#+\\s*${DID_NAME}[.:]?(?=\\s*$))(?:\\s+(.*))?$`)
// 굵은 글씨로 시작하는 목록 줄(「- **목록**을 …」)은 내용이다: 「**검증.**」 · 「**검증**」처럼 이름만 굵을 때 다음 칸으로 본다
const DID_END = /^(?:#+\s|\s*(?:[-*]\s+)?\*\*[^*]+(?:[.:]\*\*|\*\*[.:]?\s*$|\*\*[.:]\s)|\s*(?:[가-힣 ]{2,14}|How|Before|Checks|Not done|High-risk area):(?:\s|$)|🤖)/
/** PR 설명의 「변경」 칸(옛 양식은 After)을 줄로: 앞의 max줄, 한 줄은 160자까지. 그 칸이 없으면 비어 있다 (커밋 말에서 짐작하지 않는다) */
export function prDid(body, max = 3) {
  const lines = (body ?? '').replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/), at = lines.findIndex((l) => DID.test(l))
  if (at < 0) return []
  const rest = lines.slice(at + 1), end = rest.findIndex((l) => DID_END.test(l))
  return [DID.exec(lines[at])[1] ?? '', ...(end < 0 ? rest : rest.slice(0, end))].map((l) => plain(l.replace(/^\s*(?:[-*]|\d+\.)\s+/, '').trim())).filter((l) => l && !/^(?:Co-authored-by|_Requested by)/i.test(l)).slice(0, max).map(clip)
}

/**
 * 「진행」의 줄: 이 명세의 PR마다 하나, 아직 PR이 없는 단위마다 하나(기다림). 합친 수는 merged 줄의 수이고 이 명세의 합친 PR 수와 같다.
 * 단위를 적지 않은 PR은 units가 비어 있다: 어느 단위인지 짐작하지 않는다. left = 아직 할 것이 남았는가 (다 만든 명세에는 기다림을 보이지 않는다)
 */
export function specProgress(text, { file, prs, approvedOn = null, left = true }) {
  const written = writtenUnits(text), order = new Map(written.map((u, i) => [u.id, i])), names = new Map(written.map((u) => [u.id, u.name]))
  const nameOf = (ids) => ids.map((id) => names.get(id)).filter(Boolean).join(' · ') || null
  const rows = specPrs(file, prs, approvedOn).map((p) => {
    const own = prUnits(p, file), units = own.length ? own : written.filter((u) => u.prs.includes(p.number)).map((u) => u.id)
    return { units, name: nameOf(units), title: plain((p.title ?? '').replace(/\s*\(#\d+\)$/, '').replace(/\s*\(명세 \d+[^()]*\)$/, '')) || null, pr: p.number, did: p.did ?? prDid(p.body), state: p.state }
  })
  const taken = new Set(rows.flatMap((r) => r.units))
  const waits = left ? written.filter((u) => !taken.has(u.id)).map((u) => ({ units: [u.id], name: u.name, title: null, pr: null, did: u.plan ? [u.plan] : [], state: 'wait' })) : []
  const at = (r) => Math.min(...r.units.map((u) => order.get(u) ?? order.size), r.units.length ? Infinity : order.size + 1)
  return [...rows, ...waits].sort((a, b) => at(a) - at(b) || (a.pr ?? Infinity) - (b.pr ?? Infinity))
}

/** 물음이 가리키는 단위 (「PR 7에서 …」) */
const asksUnit = (q) => [...q.matchAll(/\bPR\s+(\d+[a-z]?)(?![A-Za-z\d])/g)].map((m) => m[1])
/** 그 물음이 말한, 「진행」의 줄에 있는 단위 */
const knownUnits = (rows, q) => asksUnit(q.text).filter((x) => rows.some((r) => r.units.includes(x)))
/** 그 물음이 가리키는 줄인가: 말한 단위의 줄. 말한 단위가 어느 줄에도 없으면 물음이 적힌 PR의 줄 */
const asksRow = (rows, q, r) => { const u = knownUnits(rows, q); return u.length ? u.some((x) => r.units.includes(x)) : q.pr !== null && q.pr === r.pr }
/** 하는 중인 줄을 가리키지 않는 물음이 있는가 (단위를 말하지 않았거나, 그 줄이 기다림 · 합침이다). 줄마다 되풀이하지 않고 「진행」의 머리에 한 번 보인다 */
export const asksWhole = (rows, asks) => asks.some((q) => !rows.some((r) => r.state === 'open' && asksRow(rows, q, r)))
/**
 * 하는 중인 줄 가운데 사용자의 답을 기다리는 것을 turn으로. waiting = 맡은 대화가 사용자를 기다리는 PR들,
 * asks = 답하지 않은 물음 (pr = 그 물음이 적힌 브랜치의 PR. main의 물음은 null)
 */
export function progressNow(rows, { waiting, asks }) {
  const blocks = (r) => asks.some((q) => asksRow(rows, q, r))
  return rows.map((r) => (r.state === 'open' && (waiting.has(r.pr) || blocks(r)) ? { ...r, state: 'turn' } : r))
}

// ---------- 판단 ----------
const JUDGE = /^[-*][ \t]+(?:\*\*)?(J\d+)\.(?:\*\*)?[ \t]*(.*)$/
/** 다르게 정했을 때 공개 명세의 `바꿈: 날짜 · ` 뒤에 적는 말. 사용자의 말은 개인 저장소에 있다 (spec-talk.ts withJudged) */
export const JUDGE_SET = '다르게 정함'
/** 「판단」 칸: 번호 줄(`- J1. 무엇이 부딪혔나`)과 그 아래의 `판단:` · `근거:` · `바꿈:` · `결과:`. 바꿈은 사용자가 다르게 정한 것이고 마지막 것이 지금의 판단이다. 결과는 맡은 대화가 그 바로 위의 바꿈을 공개해도 되는 한 문장으로 옮긴 것이다.
 * judged = 이 글에서 사용자가 앱으로 적은 바꿈의 기록 모두 (readJudged · joinJudged). mine = 마지막 바꿈이 마지막 기록과 맞다: 에이전트도 그 줄을 적을 수 있어, 맞지 않거나 사용자가 거뒀으면(null) 사용자의 말로 보이지 않는다 */
export function specJudgments(text, judged = {}) {
  const out = []
  for (const l of (specSection(specFrontMatter(text).body, '판단') ?? '').split('\n')) {
    const item = JUDGE.exec(l)
    if (item) { out.push({ id: item[1], text: plain(item[2]), decided: null, grounds: [], changed: [], mine: false }); continue }
    const sub = /^\s+(?:[-*][ \t]+)?(판단|근거|바꿈|결과):[ \t]*(.*)$/.exec(l), j = out.at(-1), v = sub?.[2].trim()
    if (!j || !v) continue
    if (sub[1] === '판단') j.decided = plain(v)
    else if (sub[1] === '근거') j.grounds.push(...[...v.matchAll(/\[([^\]]+)\]\(([^)\s]+)\)/g)].map((m) => ({ name: plain(m[1]), to: m[2] })))
    else if (sub[1] === '결과') { const c = j.changed.at(-1); if (c) c.result = plain(v) }
    else { const c = /^(\d{4}-\d{2}-\d{2})[ \t]*·[ \t]*(.+)$/.exec(v); if (c) j.changed.push({ on: c[1], words: c[2] }) }
  }
  for (const j of out) { const now = judgedOf(j); j.mine = !!now && same(judged[j.id]?.at(-1), now) }
  return out
}
const same = (a, b) => a?.sum === b?.sum && a?.date === b?.date
/** 바꿈 한 줄(없으면 마지막 것)의 날짜와, 판단과 그 말의 해시. 「다르게 정함」 줄은 글자가 모두 같아 그날의 몇째 줄인지도 넣는다: 에이전트가 같은 줄을 더 적어도 사용자의 기록과 맞지 않는다 */
const judgedOf = (j, line = j.changed.at(-1)) => {
  const n = line?.words === JUDGE_SET ? [j.changed.slice(0, j.changed.indexOf(line) + 1).filter((c) => c.on === line.on && c.words === JUDGE_SET).length] : []
  return line ? { sum: sumOf([j.id, j.text, j.decided ?? '', line.words, ...n].join('\n')), date: line.on } : null
}
/**
 * before → after에서 적을 기록 (판단의 번호 → 해시와 날짜, null = 거둠). 앱이 사용자의 저장(undone = 되돌리기)에서만 부른다. judged = 그때까지의 기록.
 * - 새로 적은 바꿈은 적는다. 되돌리기에는 새로 적은 것이 없다.
 * - 바꿈은 그대로이고 판단의 글만 고쳤으면, 앞의 것이 사용자의 기록일 때만 새 해시로 다시 적는다. 이미 있던 바꿈은 누가 적었는지 모르므로 사용자의 것으로 만들지 않는다.
 * - 그 밖(지움 · 앞의 말로 돌아감 · 되돌리기)은 거둠이고, 되살아난 말이 바로 앞의 기록일 때만 그 기록을 다시 적는다
 */
export function judgedIn(before, after, judged = {}, undone = false) {
  const had = specJudgments(before), now = specJudgments(after)
  return Object.fromEntries([...new Set([...had, ...now].map((j) => j.id))].flatMap((id) => {
    const a = had.filter((j) => j.id === id).at(-1), b = now.filter((j) => j.id === id).at(-1), was = a ? judgedOf(a) : null, is = b ? judgedOf(b) : null, list = judged[id] ?? [], last = b?.changed.at(-1)
    if (same(was, is)) return []
    const line = (c) => c?.on === last.on && c.words === last.words, times = (j) => j?.changed.filter(line).length ?? 0
    if (last && !undone && times(b) > times(a)) return [[id, is]]
    if (last && !undone && line(a.changed.at(-1))) return same(list.at(-1), was) ? [[id, is]] : []
    return [[id, is && beforeThat(list, was, is) ? is : null]]
  }))
}
/** 그 기록들에서 was 바로 앞이 is인가. was가 있으면 마지막 거둠 뒤의 것만 보고, 없으면(지운 것을 되돌림) 마지막 거둠의 바로 앞을 본다 */
function beforeThat(list, was, is) {
  const live = list.slice(list.lastIndexOf(null) + 1)
  return was ? live.some((p, i) => i > 0 && same(p, was) && same(live[i - 1], is)) : list.at(-1) === null && same(list.at(-2), is)
}
/** 두 글의 판단마다의 바꿈이 같은가: 에이전트가 낸 글은 줄을 더하거나 지우거나 다른 판단 아래로 옮길 수 없다. 결과는 에이전트가 적는 줄이라 보지 않는다 */
export const sameChanges = (a, b) => { const of = (t) => JSON.stringify(specJudgments(t).flatMap((j) => (j.changed.length ? [[j.id, j.changed.map((c) => [c.on, c.words])]] : []))); return of(a) === of(b) }
/** 저장마다의 기록(옛것부터)을 판단마다 모두 모은 것 */
export function joinJudged(...all) {
  const out = {}
  for (const [id, p] of all.flatMap((x) => Object.entries(x))) (out[id] ??= []).push(...(Array.isArray(p) ? p : [p]))
  return out
}
/** 앱에서 마지막으로 정한 말이 글에 없는 판단의 번호: 말을 지웠거나 고쳤거나, 그 판단의 글이 바뀌었거나, 판단을 지웠다. 사용자가 거둔 것은 아니다 */
export function lostJudgments(text, judged) {
  const all = specJudgments(text)
  return Object.entries(judged).flatMap(([id, l]) => { const last = l.at(-1); return last && !all.some((j) => j.id === id && j.changed.some((c) => same(last, judgedOf(j, c)))) ? [id] : [] })
}
/** 앱이 여는 PR의 설명에 적는 줄. 누른 「확인함」의 줄(spec-doc.mjs pressedLine)과 같은 방식이다 */
export const judgedLines = (file, judged) => Object.entries(judged).map(([id, p]) => `사용자가 바꾼 판단: \`${file}\` · ${id} · ${p ? `\`${p.sum}\` · ${p.date}` : '거둠'}`)
/** git log에서 그 줄이 있는 커밋을 찾는 말 (PRESSED_GREP에 더한다) */
export const JUDGED_GREP = '--grep=사용자가 바꾼 판단: `'
/** 커밋의 글들(옛것부터)에서 읽은 바꿈: 판단마다 모두. 앱이 연 PR의 커밋만 본다 */
export function readJudged(messages) {
  const out = new Map()
  for (const l of messages.filter((m) => m.trimStart().startsWith(DOC_PR)).flatMap((m) => m.split(/\r?\n/))) {
    const x = /^사용자가 바꾼 판단: `([^`]+)` · (J\d+) · (?:`([0-9a-f]{14})` · (\d{4}-\d{2}-\d{2})|거둠)$/.exec(l.trim()), file = x?.[1].replace('/archive/', '/')
    if (x) out.set(file, joinJudged(out.get(file) ?? {}, { [x[2]]: x[3] ? { sum: x[3], date: x[4] } : null }))
  }
  return (file) => out.get(file.replace('/archive/', '/')) ?? {}
}

/** 「다르게 정하기」: 그 판단 아래에 다르게 정했다는 한 줄을 적은 글. 앞의 판단과 앞의 줄은 남긴다. 그 번호가 없거나 둘이면 null. 사용자의 말을 넘기면(2026-12-31 앞의 꼴) 그 말을 적고, 마지막 말과 같으면 받은 글 그대로다 */
export function changeJudgment(text, id, day, words = JUDGE_SET) {
  const said = words.replace(/\s+/g, ' ').trim(), all = specJudgments(text), found = all.filter((j) => j.id === id)
  if (!said || found.length !== 1) return null
  if (said !== JUDGE_SET && found[0].changed.at(-1)?.words === said) return text
  const { body } = specFrontMatter(text), front = text.slice(0, text.length - body.length), eol = /\r\n/.test(body) ? '\r\n' : '\n'
  const raw = body.split(/\r?\n/), seen = unfenced(body)
  const start = seen.findIndex((l) => /^\*\*판단(?:\s*\([^)]*\))?\.?\*\*|^#{2,6}[ \t]+(?:\d+\.[ \t]*)?판단\.?[ \t]*$/.test(l))
  const at = seen.findIndex((l, i) => i > start && JUDGE.exec(l)?.[1] === id)
  if (start < 0 || at < 0) return null
  let end = at + 1
  while (end < seen.length && /^\s+\S/.test(seen[end])) end++
  raw.splice(end, 0, `  - 바꿈: ${day} · ${said}`)
  return front + raw.join(eol)
}

// ---------- 맡은 브랜치에만 있는 것 ----------
/** 맡은 브랜치의 글에 새로 적힌 물음과 판단. base = 그 브랜치가 갈라진 때의 글, main = 지금 main의 글: 이미 main에 있는 것은 빼서 한 번만 센다.
 * changed = 그 브랜치가 바꾼 승인한 칸과, 이미 있던 물음(답이 없던 것에 단 답은 빼고) · 판단을 바꾸거나 지운 칸. main에서 바뀐 것은 넣지 않는다.
 * 갈라진 때의 글을 모르면(null) changed도 null이다: 견주지 못한 것을 바뀌지 않은 것이나 바뀐 것으로 보이지 않는다 */
export function branchOnly(branchText, baseText, mainText) {
  const asks = (t) => questionLines(specSection(specFrontMatter(t).body, '정할 것') ?? '')
  const fresh = (read) => { const old = read(baseText ?? mainText), now = read(mainText); return read(branchText).filter((x) => !old.some((o) => o.id === x.id) && !now.some((o) => o.id === x.id && o.text === x.text)) }
  const differs = (read, same) => { const main = read(mainText), now = read(branchText); return read(baseText).some((o) => { const at = (l) => l.find((x) => x.id === o.id); return !same(o, at(now)) && !same(at(main), at(now)) }) }
  const json = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  const main = changedAfterApproval(mainText, branchText)
  // 토의를 떼어 둔 물음에 답하면 그 줄의 글이 결과로 바뀐다 (spec-talk.ts): 물음을 바꾼 것이 아니라 답한 것이다
  const answered = (a, b) => ({ ...b, answer: null, ...(a.talk && b.talk && { text: a.text }) })
  // 다르게 정한 판단에 맡은 대화가 결과를 적은 것도 판단을 바꾼 것이 아니다
  const told = (a, b) => ({ ...b, changed: b.changed.map(({ result, ...c }, i) => (a.changed[i]?.result && result ? { ...c, result } : c)) })
  return {
    questions: fresh(asks), judgments: fresh(specJudgments),
    changed: baseText === null ? null : [...changedAfterApproval(baseText, branchText).filter((n) => main.includes(n)),
      ...(differs(asks, (a, b) => json(a, a && b && !a.answer ? answered(a, b) : b)) ? ['정할 것'] : []), ...(differs(specJudgments, (a, b) => json(a, a && b ? told(a, b) : b)) ? ['판단'] : [])],
  }
}
/** 브랜치에만 있는 물음의 id: 두 브랜치가 같은 번호를 써도 갈린다. 번호는 마지막 # 뒤다 */
export const branchAskId = (file, from, id) => `${file}@${from}#${id}`
/** 맡은 브랜치들의 답하지 않은 물음. 끝난 명세와 같은 글의 물음은 세지 않는다 */
export function branchAsks(spec, branches) {
  if (spec.state === '완료' || spec.archived || spec.design) return []
  const said = new Set(spec.questions.map((q) => q.text))
  return branches.flatMap((b) => b.questions.filter((q) => !q.answer && !said.has(q.text) && said.add(q.text)).map((q) => ({ id: branchAskId(spec.file, b.source.id, q.id), q, from: b.source.id, pr: b.pr })))
}
