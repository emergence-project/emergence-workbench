/**
 * 명세(.agents/specs/) · 목표(.agents/goals/) 글 한 장을 읽는 함수 (명세 133). 앱 문서 화면, 서버, `pnpm agent:dev-status`가 이 파일 하나를 쓴다.
 * 스크립트는 설치 없이 node만으로 돌아야 해서 .ts가 아니라 .mjs로 두고 spec-lines.mjs(줄과 칸 나누기)와 spec-words.mjs(화면에 보일 말), goal-parts.mjs(목표의 칸)만 import한다. 타입은 spec-doc.d.mts.
 * 글만 받는다: 파일 · git · 네트워크를 읽지 않는다. PR에서 정하는 값(진행 중, 맡은 에이전트)은 PR 목록을 인자로 받는다.
 * 글의 꼴은 .agents/specs/README.md에 있다.
 */
import { areaNames, branchAgent, firstSentence, plain, readTry } from './spec-words.mjs'
import { GOAL_CONDITIONS, GOAL_ENDED, GOAL_WHY, goalIds, goalParts } from './goal-parts.mjs'
import { BRIEF_COUNT, isReport, lineKinds, noComments, partNumber, REPORT_PARTS, reportRanges, seenLines, unfenced } from './spec-lines.mjs'
export { BRIEF_COUNT, branchAgent, isReport, lineKinds, REPORT_PARTS, reportRanges, seenLines, unfenced }

export const SPEC_STATES = ['작성 중', '승인 기다림', '승인함', '진행 중', '확인 기다림', '완료']
/** 머리말 status에 적는 말. 나머지 넷은 본문과 PR에서 읽는다 */
export const WRITTEN_STATES = ['작성 중', '승인 기다림']
/** 승인한 뒤 바뀌면 다시 승인받는 칸 */
export const APPROVED_SECTIONS = ['승인할 내용', '목표', '완료 조건', '하지 않을 것', '건드릴 영역']
/** 승인할 내용의 줄 수: 옛 「내가 읽을 것」과 새 양식의 여섯 칸 */
const BRIEF_LINES = 10
export const REPORT_LINES = 20
export const NO_GOAL = '없음'
const END_WORDS = ['이룸', '바뀜', '그만둠']
/** PR 하나가 명세 파일을 이보다 많이 고치면 그 명세들의 일이 아니라 글 전체를 손본 것이다 (머리말을 한 번에 적은 PR 등) */
const MANY_SPECS = 5

/** 2026-12-24에 한 번 옮긴 옛 명세 열하나와 사용자 확인으로 남긴 조건 (명세 133). 여기 없는 글의 `옮김:` 줄은 읽지 않는다: 그 줄을 적어 나머지 조건을 건너뛰지 못하게. 더하지 않는다 */
const MOVED = {
  '58-app-chat-sandbox': 'C6 C7', '85-ai-connect': 'C1', '91-sync-folder-library': 'C1 C2 C3 C8', '95-confirm-card': 'C11', '110-independent-check': 'C14', '111-chat-two-layers': 'C3',
  '112-explore-chat-note-tools': 'C3', '113-task-migrate-flow-readonly': 'C8', '114-agent-panel-home-names': 'C2 C10', '123-machine-verification': 'C9 C14 C15 C17', '127-work-status-board': 'C8',
}

/** 조건이나 물음 아래에 뒤에 적히는 줄: 조건을 바꾼 것이 아니다. 「해 보기 (초안)」은 승인한 뒤 에이전트가 적은 것이고, 승인할 때 적은 「해 보기」는 조건의 글이다 */
const MARK = /^\s+(?:[-*][ \t]+)?(?:근거|확인|확인함|아님|답|해 보기 \(초안\)):/

const FRONT = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/

/** 머리말의 한 줄짜리 칸들과 본문. 값은 따옴표를 벗긴 글이다 (겹친 YAML은 읽지 않는다: 이 글들의 머리말은 한 줄 칸뿐이다) */
export function specFrontMatter(text) {
  const m = FRONT.exec(text)
  const fields = {}
  if (!m) return { fields, body: text }
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z][\w-]*):(?:[ \t]+(.*))?$/.exec(line)
    if (!kv) continue
    let v = (kv[2] ?? '').trim()
    if (/^"(?:[^"\\]|\\.)*"$/.test(v)) { try { v = JSON.parse(v) } catch { v = v.slice(1, -1) } }
    else if (/^'(?:[^']|'')*'$/.test(v)) v = v.slice(1, -1).replace(/''/g, "'")
    fields[kv[1]] = v
  }
  return { fields, body: text.slice(m[0].length) }
}

/** 글 끝의 이력 줄은 어느 칸의 글도 아니다 */
const HISTORY = /^(?:끝|고침|옮김):/
/** 칸 하나의 글: 「**이름.** …」이면 다음 굵은 머리나 제목까지, 「## 이름」이면 같은 수준의 다음 제목까지. 새 양식의 열두 칸은 `##` 제목만 칸이다: 화면에 다른 칸의 글로 보이는 줄을 읽지 않게. 없으면 null */
export function specSection(body, name) {
  const all = seenLines(body)
  if (REPORT_PARTS.includes(name) && isReport(all)) {
    const at = reportRanges(all, name)
    return at.length ? at.map(([a, b]) => all.slice(a + 1, b).filter((l) => !HISTORY.test(l)).join('\n').trim()).join('\n\n').trim() : null
  }
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const bold = new RegExp(`^\\*\\*${esc}(?:\\s*\\([^)]*\\))?\\.?\\*\\*[ \\t]*(.*)$`)
  const head = new RegExp(`^(#{2,6})[ \\t]+(?:\\d+\\.[ \\t]*)?${esc}(?:\\s*\\([^)]*\\))?\\.?[ \\t]*$`)
  for (let i = 0; i < all.length; i++) {
    const b = bold.exec(all[i]), h = head.exec(all[i])
    if (!b && !h) continue
    const out = b ? [b[1]] : []
    for (const l of all.slice(i + 1)) {
      const next = /^(#{1,6})[ \t]/.exec(l)
      if (next && (b || next[1].length <= h[1].length)) break
      if (b && /^\*\*[^*]+\.\*\*/.test(l)) break
      if (HISTORY.test(l)) continue
      out.push(l)
    }
    return out.join('\n').trim()
  }
  return null
}

const ISO = /\b(\d{4})-(\d{2})-(\d{2})\b/
/** 글의 첫 날짜 (2026-12-24 또는 12/24). 해가 없는 날짜는 updated(글을 마지막으로 고친 날)보다 늦지 않은 가장 가까운 해로 읽는다. 모르면 null */
function dateIn(s, updated) {
  const iso = ISO.exec(s), md = /\b(\d{1,2})\/(\d{1,2})\b/.exec(s)
  if (iso && (!md || iso.index < md.index)) return iso[0]
  const last = ISO.exec(updated ?? '')
  if (!md || !last) return null
  const day = `${md[1].padStart(2, '0')}-${md[2].padStart(2, '0')}`
  return `${day <= last[0].slice(5) ? last[1] : Number(last[1]) - 1}-${day}`
}

/** 「승인」 칸의 머리: 옛 글은 「**승인.**」이나 「## 승인」, 새 양식은 「## 12. 승인」이다. 번호가 없거나 뒤에 괄호 말 · 마침표가 있어도 화면(reportRanges)처럼 그 칸으로 읽는다. lines = seenLines(본문) */
export const approvalHead = (lines) => (isReport(lines) ? /^##[ \t]+(?:\d+\.[ \t]*)?승인(?:[ \t]*\([^)]*\))?\.?[ \t]*#*$/ : /^(?:\*\*승인\.\*\*|## 승인[ \t]*$)/)
/** 그 머리 뒤의 글 전체. 칸이 없으면 null */
function afterApproval(body) {
  const all = seenLines(body), head = approvalHead(all), at = all.findIndex((l) => head.test(l))
  return at < 0 ? null : [all[at].replace(head, ''), ...all.slice(at + 1)].join('\n')
}

/** 「승인」 칸에서 건너뛰는 설명 줄: 줄 전체가 괄호이고, 날짜도 승인 전이라는 말도 없고, 「없음」으로 시작하지 않는다. 읽는 쪽(specApproval)과 적는 쪽(doc-edit.ts firstIn)이 이것 하나로 첫 글을 고른다 */
export const approvalNote = (line) => { const l = line.trim(); return /^\([^()]*\)$/.test(l) && !/\d{1,2}\/\d{1,2}|\d{4}-\d{2}|승인 전|미승인|아직|^\(\s*없음/.test(l) }

/**
 * 승인: 「승인」 칸의 머리 뒤 첫 글에 승인한 날짜가 있고 「승인 전」 · 「미승인」 · 「아직」 · 「없음」으로 시작하지 않는다 (양식은 적을 것이 없는 칸에 「없음」을 적게 한다).
 * 날짜가 없으면 승인 전으로 본다: 모르는 말을 승인으로 보이지 않게. 「견줌:」 줄은 다른 에이전트가 견준 결과라 승인으로 읽지 않는다
 * 줄 전체가 괄호인 설명은 건너뛴다 (approvalNote).
 */
export function specApproval(text, updated = null) {
  const after = afterApproval(specFrontMatter(text).body) ?? ''
  const first = after.split('\n').map((l) => l.trim())
    .find((l) => l && !/^[-*_(\s]*견줌:/.test(l) && !approvalNote(l)) ?? ''
  const ok = /\d{4}-\d{2}-\d{2}|\b\d{1,2}\/\d{1,2}\b/.test(first) && !/^(?:#|\*\*(?!\d)|[-*_(\s]*(?:승인 전|미승인|아직|없음))/.test(first)
  return { approved: ok, date: ok ? dateIn(first, updated) : null }
}

/** 「승인」 칸의 첫 승인 줄. 승인 전이면 빈 글 */
export function approvalLine(text) {
  if (!specApproval(text).approved) return ''
  const after = afterApproval(specFrontMatter(text).body) ?? ''
  return after.split('\n').find((l) => /\d/.test(l) && !/^[-*_(\s]*견줌:/.test(l)) ?? ''
}
/** 승인한 글의 커밋: 승인 줄에 적은 「글 `커밋`」. 이것이 있어야 승인한 뒤 다섯 칸이 바뀌었는지 견준다. 승인 전이거나 적지 않았으면 null */
export const approvalCommit = (text) => /글 `([0-9a-f]{7,64})`/.exec(approvalLine(text))?.[1] ?? null
/** 승인한 때의 다섯 칸의 해시: 승인 줄에 적은 「칸 `해시`」. 초안을 승인한 커밋은 합치며 사라져 이것으로 견준다 */
export const approvalSum = (text) => /칸 `([0-9a-f]{12,64})`/.exec(approvalLine(text))?.[1] ?? null

const compareLines = (text) => seenLines(specFrontMatter(text).body).filter((l) => /^[-*\s]*견줌:/.test(l))
/** 다른 에이전트가 「승인할 내용」과 자세한 글을 견준 마지막 결과: `견줌: 날짜 · 커밋 · 글 해시 · 결과`(해시가 없는 옛 줄도 읽는다). 「맞음」으로 시작해야 통과다 */
export function specCompare(text) {
  const m = compareLines(text).map((l) => /^[-*\s]*견줌:[ \t]*(\d{4}-\d{2}-\d{2})[ \t]*·[ \t]*`?([0-9a-f]{7,64})`?[ \t]*·[ \t]*(?:글[ \t]+`([0-9a-f]{14})`[ \t]*·[ \t]*)?(.+?)[ \t]*$/.exec(l)).filter(Boolean).at(-1)
  return m ? { date: m[1], commit: m[2], sum: m[3] ?? null, ok: /^맞음(?:[\s.·(]|$)/.test(m[4]), text: m[4] } : null
}
/** 근거 · 확인 · [x]가 뒤에 적히지 않는 승인받는 칸: 여기서 `확인:` 같은 줄과 [x]는 그냥 글이다. 「정할 것」에 뒤에 적히는 것은 `답:`뿐이다 */
const SOLID = [...REPORT_PARTS.slice(0, BRIEF_COUNT), '하지 않을 것', '건드릴 영역']
/** 새 양식의 그 칸에서 뒤에 적히는 줄인가 */
const later = (n, l) => (n === '정할 것' ? /^\s+(?:[-*][ \t]+)?답:/.test(l) : MARK.test(l) && !SOLID.includes(n))
/**
 * 토의를 떼어 둔 물음의 줄(questionLines의 talk)은 결과와 상관없이 「답 기다림」으로 견준다: 답한 것은 `답:` 줄처럼 승인한 글을 바꾼 것이 아니다.
 * 적힌 결과를 다른 결과로 바꾼 것은 해시로 알 수 없다. 승인한 글이 있으면 changedAfterApproval이, 에이전트가 올리는 글이면 서버의 specAskGuard.ts가 본다. 아래에 들여 쓴 줄이 있으면 떼어 둔 물음이 아니다
 */
function asWaiting(lines, i) {
  const l = lines[i], head = /^[-*][ \t]+(?:\*\*)?Q\d+\./.exec(l)?.[0], next = lines.slice(i + 1).find((x) => x.trim())
  return head && !/^\s/.test(next ?? '') && questionLines(l)[0]?.answer ? `${head} ${TALK_WAIT}` : l
}
/** 견준 글: 「승인」 칸 · 답 · 근거처럼 뒤에 적히는 줄은 뺀다. 새 양식은 「승인」 칸 아래에 적은 다른 칸도 넣는다: 승인하는 글이 모두 견준 글이어야 한다 */
function comparedPart(text) {
  const body = specFrontMatter(text).body, seen = seenLines(body), head = approvalHead(seen), word = (l) => l.replace(/\[[ xX]\][ \t]*/, '').trim()
  if (isReport(seen)) {
    const at = seen.findIndex((l) => head.test(l)), next = seen.findIndex((l, i) => i > at && /^##[ \t]+\S/.test(l)), end = next < 0 ? seen.length : next
    const solid = SOLID.flatMap((n) => reportRanges(seen, n).map(([a, b]) => ({ n, a, b }))), of = (i) => solid.find(({ a, b }) => i > a && i < b)?.n
    const raw = body.split(/\r?\n/)
    return raw.flatMap((l, i) => (l.trim() && (at < 0 || i < at || i >= end) && !later(of(i), seen[i]) ? [of(i) === '정할 것' && seen[i] ? asWaiting(raw, i).trim() : of(i) ? l.trim() : word(l)] : [])).join('\n')
  }
  const cut = body.search(new RegExp(head.source, 'm')), asks = (specSection(body, '정할 것') ?? '').split('\n').map((l) => l.trimEnd())
  return (cut < 0 ? body : body.slice(0, cut)).split('\n').flatMap((l, i, all) => (l.trim() && !MARK.test(l) ? [word(asks.includes(l.trimEnd()) ? asWaiting(all, i) : l)] : [])).join('\n')
}
export const sameCompared = (a, b) => comparedPart(a) === comparedPart(b)
/** 견준 글의 해시 (cyrb53). 글이 바뀌었는지만 본다: 이 파일은 아무것도 import하지 않아 암호 해시를 쓰지 않는다 */
export const comparedSum = (text) => sumOf(comparedPart(text))
export function sumOf(words) {
  let a = 0xdeadbeef, b = 0x41c6ce57
  for (const c of words) { const n = c.codePointAt(0); a = Math.imul(a ^ n, 2654435761); b = Math.imul(b ^ n, 1597334677) }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(16).padStart(14, '0')
}
/** 사용자와 앱만 적는 글: 「승인」 칸 전체와 `견줌:` · `고침:` 줄, 「판단」의 `바꿈:` 줄. 에이전트가 낸 글이 이것을 바꾸었는지 본다 */
export function approvalMarks(text) {
  const { body } = specFrontMatter(text)
  const part = afterApproval(body)?.split(/^(?:\*\*[^*\n]+\.\*\*|#{1,6}[ \t])/m)[0].trim() ?? null
  return JSON.stringify([approvalLine(text), part, compareLines(text), unfenced(body).filter((l) => /^[-*\s]*(?:고침|바꿈):/.test(l))])
}

/** 사용자가 확인하는 조건인가: 괄호 안의 한 칸이 「사용자」나 「사용자 (…) 확인」이다. 「(12/24 사용자)」는 누가 정했는지라 아니다 */
const byUser = (s) => [...s.matchAll(/\(([^()]*)\)/g)].some((m) => m[1].split(/\s*[·,]\s*/).some((x) => /^사용자(?:\s*\S*\s*확인)?$/.test(x.trim())))

/** 앱이 연 PR의 제목 앞 (서버 appDocsJob.ts titleOf) */
export const DOC_PR = '앱 문서: 「'
/**
 * 사용자가 화면에서 누른 「확인함」과, 그것을 거둔 일(사용자가 다시 골랐거나, 확인 대화가 어긋남을 찾았다). 앱이 연 PR의 설명에 적어 합친 커밋에 남는다. 글의 `확인함:` 줄은 에이전트도 적을 수 있어, 이 줄이 있는 것만 센다.
 * sum = 확인한 조건의 글의 해시: 조건의 글이 바뀌었으면 그 확인이 아니다
 */
export const pressedLine = (file, key, p) => {
  const h = heldOf(key), ok = /^(\S+) 맞음$/.exec(key)?.[1], [on, off] = RECORDS[h ? 2 : ok ? 1 : 0]
  return `${p ? on : off}: \`${file}\` · ${h?.id ?? ok ?? key}${h || p ? ` · \`${h?.sum ?? p.sum}\`` : ''}${p ? ` · ${p.date}` : ''}`
}
/** 앱이 연 확인 대화가 「맞음」으로 답한 조건의 기록의 자리. 누른 확인처럼 이 기록과 맞는 `확인:` 줄만 센다: 에이전트도 그 줄을 적을 수 있다 (12/26 사용자 결정) */
export const okKey = (id) => `${id} 맞음`
/**
 * 앱이 연 확인 대화가 「확인 못 함」으로 답한 조건의 기록의 자리. 누른 확인과 같은 곳(pressed)에 다른 이름으로 둔다: 사용자가 눌러도 남아, 그 뒤 글이 바뀌어도 사용자의 확인을 거친다.
 * 조건의 글의 해시까지가 이름이다: 같은 번호에 다른 조건을 앉혀 확인받아도 앞의 기록은 남는다. 앱이 연 확인이 바로 그 글에 낸 새 결과(맞음 · 어긋남)만 지운다
 */
export const heldKey = (id, sum) => `${id} 확인 못 함 ${sum}`
const heldOf = (key) => { const m = /^(C\d+[a-z]?) 확인 못 함 (\S+)$/.exec(key); return m && { id: m[1], sum: m[2] } }
export const isHeld = (key) => !!heldOf(key)
/** 글에서 없어진 조건(sum = 기록의 해시)을 사용자가 없애도 된다고 누른 기록의 해시: 그 조건을 다시 적으면 맞지 않는다 */
export const goneSum = (sum) => sumOf(`없어짐\n${sum}`)
const RECORDS = [['사용자가 확인한 조건', '거둔 확인'], ['맞음으로 확인된 조건', '거둔 맞음'], ['확인 못 함으로 남은 조건', '거둔 확인 못 함']] // 적은 것 · 거둔 것
/** 앱만 적는 줄: 위의 기록과 사용자가 저장한 칸 · 승인한 칸(서버 approvedText.mjs savedLine · approvedLine) · 사용자가 바꾼 판단(spec-progress.mjs judgedLines) */
export const isRecord = (line) => [...RECORDS.flat(), '사용자가 저장한 칸', '사용자가 승인한 칸', '사용자가 바꾼 판단'].some((x) => line.trim().startsWith(`${x}: \``))
export const PRESSED_GREP = ['--fixed-strings', ...RECORDS.flat().map((x) => `--grep=${x}: \``)] // git log에서 그 기록이 있는 커밋을 찾는 말
const plainPath = (file) => file.replace('/archive/', '/')
/**
 * 커밋의 글들(옛것부터)에서 읽은 확인. 조건마다 마지막 것이 남는다. 앱이 연 PR의 커밋만 본다. messages가 null이면 읽지 못한 것이다: 빈 기록과 다르다 (readSpecDoc이 완료로 보지 않는다).
 * 글 뒤의 `\x02커밋`은 그 커밋이다. history(specHistory)가 있으면 이제 없는 경로의 「확인 못 함」을 다른 명세가 잇고(was = 기록한 파일), 이름을 바꿨다 되돌린 「맞음」은 세지 않는다
 */
export function readPressed(messages, history) {
  if (!messages) return () => null
  const out = new Map(), left = new Map()
  for (const said of messages.filter((x) => x.trimStart().startsWith(DOC_PR))) {
    const [m, commit] = said.split('\x02')
    for (const l of m.split(/\r?\n/)) {
      const [, kind = '', at, id, sum, date] = /^([^:`]+): `([^`]+)` · (C\d+[a-z]?)(?: · `([0-9a-f]{14})`)?(?: · (\d{4}-\d{2}-\d{2}))?$/.exec(l.trim()) ?? []
      const key = kind.includes('확인 못 함') ? heldKey(id, sum) : kind.includes('맞음') ? okKey(id) : id, p = date ? { sum, date } : null
      if (!at || pressedLine(at, key, p) !== l.trim()) continue // 앱이 적는 그대로인 줄만 받는다
      // 이름을 여러 번 바꾼 명세: 마지막 이름으로 모은다. 뒤의 이름에서 지운 기록은 앞의 이름의 것도 지워진 것이다
      const file = plainPath(at), next = isHeld(key) && history?.next(file, commit?.trim())
      out.set(file, { ...out.get(file), [key]: key === okKey(id) && history?.renamed(file, commit?.trim()) ? null : p })
      if (next) left.set(`${next.end} ${key}`, { key, next, p: p && { ...p, was: file } })
    }
  }
  return (path) => {
    const file = plainPath(path), from = [...left.values()].flatMap(({ key, next, p }) => { const via = p && next.via(file); return via ? [[key, { ...p, via }]] : [] })
    return { ...Object.fromEntries(from), ...out.get(file) }
  }
}
/** `git log -M --name-status`의 파일 줄에서 명세가 들어오고 나가고 이름을 바꾼 것 */
export function historyRow(id, title, rest) {
  const rows = rest.split('\n').filter(Boolean).map((l) => l.split('\t')), of = (k) => rows.filter((r) => k.includes(r[0][0])).map((r) => r.slice(1))
  return { id, title, files: rows.flatMap((r) => r.slice(1)), adds: of('AC').map((r) => r.at(-1)), drops: of('D').flat(), moves: of('R') }
}
/**
 * main의 커밋들(새것부터, historyRow)에서 없어진 명세의 기록을 누가 이어받는지, 커밋의 차례로 본다. `archive/`로 옮기거나 꺼낸 것은 이름이 그대로인 것으로 본다.
 * - git이 이름을 바꾼 것으로 본 명세가 이어받는다 (번호가 같으면 number, 다르면 new)
 * - 그런 명세가 없으면 없어진 커밋이나 그 뒤에 들어온 명세가 받는다: 번호가 같은 것이 하나면 그것(number), 아니면 모두(new). 들어온 뒤 사용자가 앱에서 승인한 것은 새 명세라 받지 않는다
 * - 나머지는 조건의 글이 같을 때만 본다 (text). 기록한 뒤로 고친 적이 없는 명세는 그 조건을 옮겨 받았을 리 없어 보지 않는다
 */
export function specHistory(files, commits) {
  const spec = (f) => SPEC_PATH.test(f), now = new Set([...files].filter(spec).map(plainPath))
  const rows = commits.map((c) => {
    const moves = c.moves.filter(([a, b]) => spec(a) && spec(b)).map((m) => m.map(plainPath)).filter(([a, b]) => a !== b)
    const adds = [...c.adds, ...c.moves.filter(([a]) => !spec(a)).map(([, b]) => b)].filter(spec).map(plainPath), drops = [...c.drops, ...c.moves.filter(([, b]) => !spec(b)).map(([a]) => a)].filter(spec).map(plainPath)
    return { id: c.id, approves: /^앱 문서: 「.*」 승인함/.test(c.title), files: new Set(c.files.filter(spec).map(plainPath)), moves: new Map(moves), drops: new Set(drops.filter((f) => !adds.includes(f))), adds: new Set([...adds.filter((f) => !drops.includes(f)), ...moves.map(([, b]) => b)]) }
  })
  const born = new Map([...now].map((f) => [f, rows.findIndex((r) => r.adds.has(f))])), approved = (f) => rows.slice(0, born.get(f)).some((r) => r.approves && r.files.has(f))
  const indexOf = (id) => rows.findIndex((r) => r.id === id), after = (id) => rows.slice(0, indexOf(id) < 0 ? rows.length : indexOf(id))
  return {
    renamed: (file, id) => after(id).some((r) => r.moves.has(file) || r.drops.has(file)), // 그 커밋 뒤로 옮기거나 지웠나
    next(file, id) {
      if (now.has(file)) return null
      let at = indexOf(id), end = file, i = after(id).length, gone = -1
      // 기록한 뒤 이름을 바꾼 길을 따라간다. gone = 마지막 이름이 없어진 커밋
      while (i-- > 0) { const to = rows[i].moves.get(end); if (to) { end = to; if (now.has(to)) break } else if (rows[i].drops.has(end)) { gone = i; break } }
      const n = numberOf(file), later = now.has(end) || gone < 0 ? [] : [...now].filter((f) => born.get(f) >= 0 && born.get(f) <= gone), same = later.filter((f) => numberOf(f) === n), only = n && same.length === 1 ? same[0] : null
      return { end, via: (f) => {
        if (f === end || f === only || (!only && later.includes(f) && !approved(f))) return f === only || (f === end && numberOf(f) === n) ? 'number' : 'new'
        return at < 0 || rows.slice(0, at).some((r) => r.files.has(f)) ? 'text' : null
      } }
    },
  }
}

/**
 * 앱이 연 확인 대화가 이유와 함께 「확인 못 함」으로 답한 줄: `확인: 날짜 · 확인 못 함 · 이유 · 앱이 연 확인 대화`. 이유가 없으면 확인하지 않은 줄로 읽는다.
 * 이 답은 조건을 채우지 않는다: 사용자가 앱에서 「확인함」을 눌러야 한다. 사용자가 「아님」이라 하면 앱이 끝에 「아님」을 붙인다(doc-check.ts rejectCondition): 고치고 `아님:` 줄을 지우면 다시 확인받는다
 */
const isUnsure = ({ review, rejected }) => { const m = /^\d{4}-\d{2}-\d{2} · 확인 못 함 · [^·]*[\p{L}\p{N}][^·]* · 앱이 연 확인 대화( · 「아님」)?$/u.exec(review?.text ?? ''); return !!m && (!m[1] || !!rejected) }

/** 「맞음」 · 「어긋남」 · 「확인 못 함」 가운데 먼저 적은 것이 답이다: 어긋남의 이유에 든 「맞음」은 답이 아니다 */
const saysOk = (v) => ISO.test(v) && !!/(?:^|·)\s*(?:(맞음)(?:\s|·|$)|(?:어긋남|확인 못 함)(?![가-힣]))/.exec(v)?.[1]

/** 완료 조건 줄. 번호(C1.)가 있는 맨 앞 수준의 줄만 조건이다. pressed = 앱에서 누른 확인 (없으면 `확인함:`과 「맞음」을 하나도 세지 않는다). real = 근거가 진짜인지 보는 것 (spec-evidence.mjs. 없으면 꼴만 본다) */
function readConditions(section, left, pressed, approvedOn, file, real = null) {
  // 번호가 다른 새 명세는 승인이 기록보다 뒤면 정말 새 명세로 본다
  const out = [], holds = Object.entries(pressed).flatMap(([key, p]) => (p && isHeld(key) ? [{ ...p, ...heldOf(key), key, loose: p.via === 'text' || (p.via === 'new' && !!approvedOn && approvedOn > p.date) }] : []))
  let unnumbered = 0
  for (const l of (section ?? '').split('\n')) {
    const item = /^[-*][ \t]+(?:\[([ xX])\][ \t]*)?(.*)$/.exec(l)
    if (item) {
      const c = /^(?:\*\*)?(C\d+[a-z]?)\.(?:\*\*)?[ \t]*(.*)$/.exec(item[2])
      if (!c) { unnumbered++; out.push(null); continue }
      const words = [...c[2].matchAll(/\(([^()]*)\)/g)].map((m) => m[1]).join(' ')
      out.push({ id: c[1], text: plain(c[2]), words: [c[2].trim()], how: null, methods: [...(/시험|테스트/.test(words) ? ['시험'] : []), ...(/그림|shots/.test(words) ? ['그림'] : []), ...(byUser(c[2]) ? ['사용자 확인'] : [])], checked: /x/i.test(item[1] ?? ''), evidence: null, review: null, confirmed: null, rejected: null })
      continue
    }
    const cur = out.at(-1), sub = /^\s+(?:[-*][ \t]+)?(근거|확인|확인함|아님):[ \t]*(.*)$/.exec(l)
    if (!cur) continue
    if (/^\s+\S/.test(l) && !MARK.test(l)) cur.words.push(l.trim())
    const how = /^\s+(?:[-*][ \t]+)?해 보기( \(초안\))?:[ \t]*(\S.*)$/.exec(l)
    if (how && !(how[1] && cur.how)) cur.how = readTry(how[2], !!how[1])
    if (!sub) continue
    const v = sub[2].trim()
    // 근거는 가리키는 것이 있어야 한다: PR 번호, 주소, 파일. main의 글이면 그것이 진짜여야 한다 (spec-evidence.mjs)
    if (sub[1] === '근거') { if (/#\d+|https?:\/\/|`[^`]+`|\]\([^)]+\)/.test(v) && (!real || real.points(v, file))) cur.evidence = v }
    else if (sub[1] === '확인') cur.review = { ok: saysOk(v), text: v }
    else if (sub[1] === '확인함') { cur.confirmed = ISO.exec(v)?.[0] ?? null; if (cur.confirmed) cur.rejected = null }
    else { cur.rejected = v || null; cur.confirmed = null }
  }
  const items = out.filter(Boolean), isText = (h, words) => sumOf([h.id, ...words].join('\n')) === h.sum
  // 기록은 글이 같은 조건의 것이다(번호는 달라도 된다). 그런 조건이 없을 때만 번호로 찾고, 둘 다 없으면 글에서 없어진 것이다
  const lost = holds.filter((h) => !h.loose && !items.some((c) => isText(h, c.words)))
  const list = items.map(({ words, ...c }) => {
    const sum = sumOf([c.id, ...words].join('\n')), p = pressed[c.id], ok = pressed[okKey(c.id)]
    // 적혀 있어도 이 글의 조건에 사용자가 앱에서 누른 것, 앱이 연 확인 대화가 낸 「맞음」이 아니면 세지 않는다
    const claimed = c.confirmed && !(p && p.sum === sum && p.date === c.confirmed) ? c.confirmed : null
    if (claimed) c.confirmed = null
    if (c.review?.ok && !(ok?.sum === sum && ok.date === ISO.exec(c.review.text)[0])) c.review = { ok: false, text: c.review.text, claimed: true }
    // left = 옛 명세를 옮길 때 사용자 확인으로 남긴 조건: 나머지 방법은 옮길 때 끝난 것으로 보았다
    const asks = left.includes(c.id) || c.methods.includes('사용자 확인'), other = !left.includes(c.id) && (!asks || c.methods.length > 1)
    // 다른 에이전트가 「확인 못 함」으로 답한 조건은 사용자 확인이 된다: 다시 확인시키지 않고, 누르기 전에는 채워지지 않는다. 그 답보다 먼저 누른 것은 세지 않는다
    // 앱의 기록(held)이 있으면 글의 `확인:` 줄이 무엇이든 그렇다. 앞서 누른 것은 기록과 함께 거두므로 날짜로 견주지 않는다: 컴퓨터마다 날짜가 다를 수 있다. 이어받은 기록(via)만 날짜를 본다
    const same = holds.filter((h) => isText(h, words)), mine = [...same, ...lost.filter((h) => h.id === c.id)], held = mine.length > 0
    const since = held ? mine.filter((h) => h.via).map((h) => h.date).sort().at(-1) : null
    const unsure = held || (other && isUnsure(c)), user = asks || unsure
    if (unsure && c.confirmed && c.confirmed < (held ? since ?? '' : ISO.exec(c.review.text)[0])) c.confirmed = null
    // 기록이 있는 조건은 `확인:` 줄이 없거나 「아님」 뒤에 고쳤을 때만 앱이 다시 확인한다
    const again = held && !c.rejected && (!c.review || c.review.text.endsWith(' · 「아님」'))
    // built = 사용자 확인 말고 할 것이 끝남(근거), done = 막대에 세는 줄: [x]이고 근거나 사용자 확인이 있다
    const built = !other || (c.checked && !!c.evidence)
    return { ...c, sum, claimed, user, built, done: c.checked && built && (!user || !!c.confirmed), reviewed: !other || (!again && (!!c.review?.ok || unsure)), ...(held && { held: same.map((h) => h.key) }) }
  })
  // 「확인 못 함」으로 남은 채 글에서 없어진 조건: 지우거나 바꿔 적는 것으로 확인을 건너뛰지 못하게, 사용자가 없애도 된다고 누를 때까지 남긴다
  const none = items.length ? lost.filter((h) => !items.some((c) => c.id === h.id)) : []
  for (const id of new Set(none.map((h) => h.id))) {
    // 같은 번호의 기록이 여럿이면 한 줄로 모은다: 누른 것은 번호마다 하나다
    const had = none.filter((h) => h.id === id), sums = had.map((h) => h.sum), was = [...new Set(had.map((h) => h.was ?? plainPath(file)))].map((f) => f.replace(/^.*\//, '')).join(' · '), sum = sums.length > 1 ? sumOf(sums.sort().join('\n')) : sums[0], p = pressed[id], confirmed = p?.sum === goneSum(sum) ? p.date : null
    list.push({ id, text: `「확인 못 함」으로 남은 조건이 글에서 없어짐 · 기록한 파일 ${was}`, how: { text: '이 조건을 없앤 까닭을 보고, 없애도 되면 「확인함」을 누릅니다', to: null, draft: false }, methods: ['사용자 확인'], checked: true, evidence: null, review: null, confirmed, rejected: null, sum, claimed: null, user: true, built: true, done: !!confirmed, reviewed: true, held: [], gone: true })
  }
  // 번호 줄이 하나라도 있으면 나머지 줄은 설명이다 (「확인하는 조각:」 등)
  return { list, unnumbered: list.length ? 0 : unnumbered }
}

/** 옛 「내가 읽을 것」의 네 칸 이름 */
export const BRIEF_PARTS = ['변경', '정할 것', '위험', '확인할 것']
/** 「승인할 내용」의 변경 · 정할 것 · 위험 · 확인할 것. 목표와 배경은 gaps에서만 본다 */
function readBrief(body) {
  if (isReport(seenLines(body))) { const [change, decide, risk, check] = BRIEF_PARTS.map((n) => specSection(body, n)); return { change, decide, risk, check } }
  const section = specSection(body, '내가 읽을 것')
  if (section === null) return null
  const brief = { change: null, decide: null, risk: null, check: null }
  const key = { 변경: 'change', '정할 것': 'decide', 위험: 'risk', '확인할 것': 'check' }
  let cur = null
  for (const l of section.split('\n')) {
    const m = /^(?:[-*][ \t]+)?\*\*(변경|정할 것|위험|확인할 것)\.\*\*[ \t]*(.*)$/.exec(l)
    if (m) { cur = key[m[1]]; brief[cur] = m[2].trim() }
    else if (cur && l.trim()) brief[cur] = `${brief[cur]}\n${l.trimEnd()}`.trim()
  }
  return brief
}

const NONE = /^없음(?:[.\s(]|$)/
/** 토의를 개인 저장소에 둔 물음 (spec-talk.ts): 답을 받기 전의 말, 직접 쓴 답을 한 문장으로 옮기기 전의 말, 토의를 떼어 둔 첫날(앞의 날짜로 끝나는 한 줄은 결과가 아니라 옛 물음이다) */
export const TALK_WAIT = '답 기다림', TALK_SET = '정함', TALK_FROM = '2026-12-31'

/**
 * 물음의 줄들: 번호 줄(`- Q1. …`)과 그 아래의 `배경:` · `고르기: 여럿`(함께 고를 수 있는 물음) · `추천: 이름 · 이름`(여럿을 고르는 물음의 추천) · `선택: 이름 — 설명`(하나를 고르는 물음은 첫째가 추천) · `답:` 줄.
 * `장점:` · `단점:` · `영향:` 줄은 바로 위 선택의 것이다. 적히지 않은 것은 넣지 않는다. 번호가 없는 줄은 설명이라 물음으로 세지 않는다.
 * 명세 · 목표의 「정할 것」과 할 일 파일(dev-status.mjs)이 같은 꼴을 쓴다.
 * 토의를 개인 저장소에 둔 물음(spec-talk.ts)은 한 줄뿐이다: `- Q1. 답 기다림`, 답한 뒤에는 `- Q1. 정한 결과 (날짜)`. 아래에 물음의 줄이 있거나, 물음표로 끝나거나, 날짜가 TALK_FROM 앞이면 원문으로 적은 물음이다.
 * talks = false: 떼어 둔 물음이 없는 글(할 일 파일)
 */
export function questionLines(text, talks = true) {
  const out = []
  for (const l of text.split('\n')) {
    const item = /^[-*][ \t]+(?:\*\*)?(Q\d+)\.(?:\*\*)?[ \t]*(.*)$/.exec(l)
    if (item) {
      const said = plain(item[2]), dated = talks && /^(\S.*?)[ \t]*\((\d{4}-\d{2}-\d{2})\)$/.exec(said), set = dated && dated[2] >= TALK_FROM && !/[?？]$/.test(dated[1]) ? dated : null
      out.push({ id: item[1], text: set ? set[1] : said, answer: set ? `${set[2]} · ${set[1]}` : null, background: null, options: [], ...(talks && (set || said === TALK_WAIT) && { talk: true }) })
      continue
    }
    const sub = /^\s+(?:[-*][ \t]+)?(배경|고르기|추천|선택|장점|단점|영향|답):[ \t]*(.*)$/.exec(l), q = out.at(-1), v = sub?.[2].trim()
    if (!q || !v) continue
    if (q.talk) { if (q.answer) { q.text = `${q.text} (${q.answer.slice(0, 10)})`; q.answer = null } delete q.talk }
    if (sub[1] === '답') q.answer = v
    else if (sub[1] === '배경') q.background = v
    else if (sub[1] === '고르기') { if (/^여럿/.test(v)) q.multi = true }
    else if (sub[1] === '추천') q.recommended = v.split(' · ').map((x) => plain(x)).filter(Boolean)
    else if (sub[1] !== '선택') { const o = q.options.at(-1); if (o) o[{ 장점: 'pros', 단점: 'cons', 영향: 'effect' }[sub[1]]] = plain(v) }
    else { const [name, ...rest] = v.split(' — '); q.options.push({ name: plain(name), text: plain(rest.join(' — ')) || null }) }
  }
  return out
}

/** 새 양식의 「정할 것」에서 번호 있는 물음의 줄마다 [줄 번호, 물음의 번호]: 물음 줄과 그 아래에 들여 쓴 줄(코드 울타리도) */
function askLines(body) {
  const seen = seenLines(body), raw = body.split(/\r?\n/)
  return (isReport(seen) ? reportRanges(seen, '정할 것') : []).flatMap(([a, b]) => {
    let id = null
    return raw.slice(a + 1, b).flatMap((l, i) => { if (/^\S/.test(l)) id = /^[-*][ \t]+(?:\*\*)?(Q\d+)\./.exec(seen[a + 1 + i])?.[1] ?? null; return id ? [[a + 1 + i, id]] : [] })
  })
}
/** 새 양식의 「정할 것」에 있는 물음의 번호들 (작은 것부터). 옛 양식은 물음이 승인한 글이 아니라 없다 */
export const askIds = (text) => [...new Set(askLines(specFrontMatter(text).body).map(([, id]) => id))].sort((a, b) => a.slice(1) - b.slice(1))
/** 그 번호의 물음을 뺀 글 */
export function withoutAsks(text, ids) {
  const { body } = specFrontMatter(text), gone = new Set(askLines(body).filter(([, id]) => ids.includes(id)).map(([i]) => i))
  return gone.size ? text.slice(0, text.length - body.length) + body.split(/\r?\n/).filter((_, i) => !gone.has(i)).join('\n') : text
}
/** 물음 아래의 줄. 「승인할 내용」의 줄 수에 세지 않는다 (questionLines가 읽는 이름과 같다) */
const ASK_LINE = /^\s+(?:[-*][ \t]+)?(?:배경|고르기|추천|선택|장점|단점|영향|답):/
const count = (lines) => lines.filter((l) => l.trim()).length
/**
 * 새 양식의 「승인할 내용」에서 화면에 보이는 글: 빈 칸의 이름들과 줄 수. 편집기의 줄 수와 승인의 관문이 이것 하나로 센다. 옛 양식이면 null.
 * 주석은 빼고, 글자나 숫자가 하나는 있어야 채운 칸이다. 물음 아래의 줄은 세지 않는다. 코드 상자의 줄도 보이는 글이다: 제목이나 주석으로 읽히지 않게 다른 말로 바꾸어 센다
 */
export function briefShown(body) {
  const lines = seenLines(body), kinds = lineKinds(body)
  if (!isReport(lines)) return null
  const box = (l) => (/[\p{L}\p{N}]/u.test(l) ? '코드' : l.trim() && '·')
  const seen = noComments(body.split(/\r?\n/).map((l, i) => (kinds[i] === 'code' ? box(l) : lines[i])).join('\n'))
  const parts = REPORT_PARTS.slice(0, BRIEF_COUNT).map((n) => { const v = specSection(seen, n) ?? ''; return [n, /[\p{L}\p{N}]/u.test(v) ? v : ''] })
  return { empty: parts.filter(([, v]) => !v).map(([n]) => n), lines: parts.reduce((k, [n, v]) => k + count(v.split('\n').filter((l) => n !== '정할 것' || !ASK_LINE.test(l))), 0) }
}
/** 승인을 청하기 전에 채울 칸. 새 양식은 여섯 칸, 옛 명세는 「내가 읽을 것」의 네 칸이다. 줄이 넘으면 'long' */
function briefGaps(body, brief) {
  const shown = briefShown(body)
  if (shown) return [...shown.empty, ...(shown.lines > REPORT_LINES ? ['long'] : [])]
  const old = [brief?.change, brief?.decide, brief?.risk, brief?.check]
  return [...BRIEF_PARTS.filter((_, i) => !old[i]), ...(count((specSection(body, '내가 읽을 것') ?? '').split('\n')) > BRIEF_LINES ? ['long'] : [])]
}

/** 「정할 것」의 물음. 번호 줄이 없으면 「승인할 내용」의 그 칸이 물음 하나다 */
function readQuestions(section, brief) {
  const out = questionLines(section ?? ''), given = /^\s*[-*][ \t]+답:[ \t]*(.+)$/m.exec(brief?.decide ?? '')?.[1].trim() ?? null
  const asked = brief?.decide && noComments(brief.decide).replace(/^\s*[-*][ \t]+답:.*$/gm, '').trim()
  if (!out.length && asked && !NONE.test(asked.replace(/^[-*][ \t]+/, ''))) out.push({ id: null, text: plain(asked), answer: given, background: null, options: [] })
  return out
}

/** 「건드릴 영역」의 파일: 저장소 기준 전체 경로를 백틱으로 적은 것만. 빗금 없는 이름은 저장소 맨 위의 글(AGENTS.md 등)과 package.json만 */
function readPaths(section) {
  const all = [...(section ?? '').matchAll(/`([^`\n]+)`/g)].map((m) => m[1])
  const ok = (p) => (p.includes('/') ? /^[^\s*~/:<>…][^\s*:<>…]*$/.test(p) && !p.split('/').some((x) => x === '..' || x === '.') && (p.endsWith('/') || /\.[A-Za-z0-9]+$/.test(p)) && !p.includes('//') : /^(?:[A-Z][A-Z_-]*\.md|package\.json)$/.test(p))
  return [...new Set(all.filter(ok))]
}

/** 본문의 첫 `#` 제목. 없으면 null */
export function firstHeading(body) {
  const h = seenLines(body).map((l) => /^#[ \t]+(.+?)[ \t]*#*$/.exec(l)?.[1]).find(Boolean)
  return h ? plain(h) : null
}

/** 상위 목표의 파일 이름(.md 없이). 「없음」이면 null */
export const goalId = (v) => { const s = (v ?? '').trim(); return !s || NONE.test(s) ? null : s.replace(/^.*\//, '').replace(/\.md$/, '') }

const isSpecFile = (f) => /^\.agents\/specs\/(?!README\.md$).+\.md$/.test(f)
/** archive로 옮겨도 같은 명세다 */
export const sameSpec = (a, b) => a.replace('/archive/', '/') === b.replace('/archive/', '/')

/** PR의 명세 줄이 가리킬 수 있는 경로 (저장소 기준). 번호는 겹친 일이 있어 경로로 가리킨다 */
export const SPEC_PATH = /^\.agents\/specs\/(?:archive\/)?(?!README\.md$)[^\s/\\`]+\.md$/
export const SPEC_UNIT_MAX = 80
/** PR 설명의 `명세: <경로> · <단위>` 줄. 첫 줄만 읽는다 (PR 하나는 단위 하나). 주석과 경로가 아닌 글은 지나친다. 없으면 undefined */
export function specLinkOf(body) {
  for (const one of body.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
    const m = /^[ \t]*(?:[-*][ \t]+)?명세:[ \t]*(.+?)[ \t]*$/.exec(one)
    if (!m) continue
    const [spec = '', ...rest] = m[1].replace(/`/g, '').split(/\s+·\s+/).map((x) => x.trim())
    const unit = rest.join(' · ').slice(0, SPEC_UNIT_MAX).trim()
    if (SPEC_PATH.test(spec)) return { spec, ...(unit && { unit }) }
  }
  return undefined
}

/** 합친 커밋의 글에서 명세를 말하는 줄만: 기록 전체를 들고 있지 않는다 */
export const specLines = (body) => body.split(/\r?\n/).filter((l) => /명세|\bspecs?\b/i.test(l)).join('\n')
const numberOf = (f) => /\/(\d+)-[^/]*$/.exec(f)?.[1]

/**
 * 이 명세의 일을 한 PR. 열린 PR의 설명의 `명세:` 줄이 이 명세를 가리키면(claim) 바뀐 파일이 아직 없어도 센다: 맡으면 초안 PR을 먼저 연다. 다른 명세를 가리키면 이 명세의 것이 아니다. 합친 PR은 그 줄이 있어도 아래의 날짜와 파일을 본다.
 * 그 줄이 없으면 그 명세 파일을 고쳤거나 제목이 그 명세를 가리키고(linkSpecPrs), .agents/ · STATUS.md 밖의 파일도 고친 것. 명세를 더하거나 다듬기만 한 PR, 여러 명세를 한 번에 손본 PR, 이 명세를 말하지 않고 다른 명세 파일을 새로 더한 합친 PR(adds)은 빼고,
 * 승인한 날보다 먼저 합친 것과 믿지 않는 PR(다른 계정 · fork)도 뺀다
 */
export function specPrs(file, prs, approvedOn = null) {
  return prs.filter((p) => {
    if (p.trusted === false || (p.claim && !sameSpec(p.claim, file))) return false
    if (p.claim && p.state === 'open') return true
    const specs = p.files.filter(isSpecFile)
    const mine = (f) => sameSpec(f, file), others = p.state === 'merged' && p.adds?.some((f) => isSpecFile(f) && !f.includes('/archive/') && !mine(f))
    return (!!p.claim || (specs.length <= MANY_SPECS && !others && specs.some(mine)) || !!p.specs?.some(mine)) && p.files.some((f) => !f.startsWith('.agents/') && f !== 'STATUS.md')
      && !(p.state === 'merged' && approvedOn && p.date && p.date.slice(0, 10) < approvedOn)
  })
}

/** 승인한 뒤 바뀐 칸 이름들. 조건 줄의 [x]와 근거 · 확인 줄은 조건을 바꾼 것이 아니다. 승인한 글에 없던 번호의 물음도 뺀다: 일하다 새로 묻는 것은 승인한 글을 바꾼 것이 아니다.
 * 승인한 글에 이미 적혀 있던 결과는 그대로여야 한다. 「답 기다림」이 결과가 되는 것과 「정함」이 문장이 되는 것은 바꾼 것이 아니다 */
export function changedAfterApproval(approvedText, text) {
  const had = askIds(approvedText), a = approvedParts(approvedText), b = approvedParts(withoutAsks(text, askIds(text).filter((id) => !had.includes(id))))
  const results = (t) => questionLines(specSection(specFrontMatter(t).body, '정할 것') ?? '').filter((q) => q.talk && q.answer && had.includes(q.id)), now = results(text)
  const turned = results(approvedText).some((q) => q.text !== TALK_SET && now.find((x) => x.id === q.id)?.answer !== q.answer)
  return APPROVED_SECTIONS.filter((_, i) => a[i] !== b[i] || (!i && turned))
}
const unticked = (l) => l.replace(/^([-*][ \t]+)\[[ xX]\][ \t]*/, '$1')
/**
 * 새 양식의 칸 하나에서 승인한 글의 줄들. 뒤에 적히는 줄(later)만 빼고 화면에 보이는 것을 모두 넣는다: specSection이 거르거나 MARK인 줄(코드 상자 · 주석 · `끝:` · `확인:`)과 제목의 괄호 말은 끝에 모으고 「보임」을 앞에 붙인다 (`고침:` 줄은 앱만 적고 approvalMarks가 본다).
 * 「정할 것」의 물음과 그 아래의 배경 · 선택도 승인한 글이다. 승인한 뒤 새로 물은 것은 부르는 쪽이 뺀다 (withoutAsks)
 */
function approvedLines(body, n) {
  const raw = body.split(/\r?\n/), seen = seenLines(body), own = [], also = []
  for (const [a, b] of reportRanges(seen, n)) {
    also.push(/\([^)]*\)(?=\.?[ \t]*#*$)/.exec(seen[a])?.[0] ?? '')
    for (let i = a + 1; i < b; i++) {
      const l = raw[i]
      if (!l.trim() || later(n, seen[i]) || /^고침:/.test(seen[i])) continue
      if (!seen[i] || HISTORY.test(l) || MARK.test(l)) also.push(l)
      else own.push(n === '완료 조건' ? unticked(l) : n === '정할 것' ? asWaiting(raw, i) : l)
    }
  }
  return [...own, ...also.filter(Boolean).map((l) => `보임 ${l}`)].map((l) => l.trim())
}
/** 조건을 적은 목표에서 승인한 글: 첫머리의 글, 정한 까닭의 칸, 이룬 것으로 볼 조건 (명세 143). 조건을 적지 않은 옛 목표와 명세는 앞의 읽는 법 그대로다: 승인을 잃지 않게 */
function goalLines(body) {
  const { parts, before } = goalParts(body)
  return GOAL_CONDITIONS in parts ? [before, ...[...GOAL_WHY, GOAL_CONDITIONS].map((n) => `[${n}]\n${parts[n] ?? ''}`)] : []
}
/** 다섯 칸의 글 (APPROVED_SECTIONS의 차례). 옛 명세의 첫 칸은 「내가 읽을 것」이고, 새 양식의 첫 칸은 목표 말고 1–6번이다. 이 글의 해시가 승인 줄에 적혀 있다: 읽는 법을 바꾸면 승인한 명세가 승인을 잃는다.
 * 새 양식의 첫 칸은 빈칸으로 시작한다: 글의 줄은 앞 빈칸을 떼므로 옛 양식으로 바꿔 쓴 글과 같을 수 없다. 옛 글에 정한 번호의 1–6번 제목이 섞였으면 화면에 보이는 그 칸도 넣는다 */
export function approvedParts(text) {
  const { body } = specFrontMatter(text), lines = seenLines(body), mixed = lines.some((l) => partNumber(l) && partNumber(l) <= BRIEF_COUNT)
  if (isReport(lines)) return APPROVED_SECTIONS.map((n, i) => (i ? approvedLines(body, n) : [' 열두 칸', ...REPORT_PARTS.slice(1, BRIEF_COUNT).flatMap((x) => [`[${x}]`, ...approvedLines(body, x)])]).join('\n'))
  const first = [specSection(body, '내가 읽을 것') ?? '', ...(mixed ? reportRanges(lines, REPORT_PARTS.slice(0, BRIEF_COUNT)).map(([a, b]) => lines.slice(a, b).join('\n')) : []), ...goalLines(body)].join('\n')
  return APPROVED_SECTIONS.map((n, i) => (i ? specSection(body, n) ?? '' : first).split('\n').filter((l) => !MARK.test(l)).map((l) => unticked(l).trim()).filter(Boolean).join('\n'))
}

/** 이날부터 정한 목표는 배경과 이유의 칸을 갖추어야 한다: 앞의 목표에 없는 배경을 지어내지 않는다 (2026-12-29 사용자 결정) */
export const GOAL_PARTS_FROM = '2026-12-29'
/** 채우지 않은 칸. 「없음」은 고르지 않은 방향에만 적을 수 있다 */
const goalMissing = (parts, names) => names.filter((n) => {
  const s = plain(noComments(parts[n] ?? '')).replace(/[^\p{L}\p{N} ]/gu, '').trim()
  return !s || (n !== '고르지 않은 방향' && /^(?:해당 ?없음|없음|모름|미정|나중에?|추후|TBD|TODO)$/i.test(s))
})
/** 승인하기 전에 채울 목표의 칸. name = 파일 이름. 앞이 GOAL_PARTS_FROM보다 이른 날짜인 옛 목표만 보지 않는다. 그 목표도 조건을 적어 묶어 맡기려 하면 본다 */
export function goalGaps(text, name) {
  const { parts } = goalParts(specFrontMatter(text).body), day = /^(\d{4}-\d{2}-\d{2})-/.exec(name)?.[1]
  return day && day < GOAL_PARTS_FROM && !(GOAL_CONDITIONS in parts) ? [] : goalMissing(parts, GOAL_WHY)
}
/** 바꾸거나 그만둔 목표에 빠진 칸 (specFiles.test.ts가 CI에서 본다) */
export const goalEndGaps = (text) => goalMissing(goalParts(specFrontMatter(text).body).parts, GOAL_ENDED)

/**
 * 글 한 장을 읽는다. file은 저장소 기준 경로(.agents/specs/… · .agents/goals/…): 번호 · 종류 · archive를 여기서 안다.
 * prs = 열린 PR과 합친 PR (없으면 PR로 정하는 상태는 나오지 않는다), approvedText = 승인한 때의 글 (있으면 바뀐 칸을 본다),
 * comparedText = 해시를 적지 않은 옛 견줌 줄에서 견준 때의 글 (없으면 바뀐 것으로 본다: 읽지 못한 것을 통과로 보이지 않는다),
 * updated = 이 글을 마지막으로 고친 날 (「12/24」처럼 해가 없는 승인 날짜를 읽는 데 쓴다), pressed = 이 글에서 사용자가 앱에서 누른 확인과 앱이 연 확인 대화의 결과 (readPressed. 없으면 확인을 세지 않는다).
 * pressed가 null이면 기록을 읽지 못한 것이다: 확인을 세지 않고, 완료나 확인 기다림으로 보지 않는다 (unread)
 */
export function readSpecDoc(text, { file, prs = [], approvedText = null, comparedText = null, updated = null, pressed = {}, real = null }) {
  const { fields, body } = specFrontMatter(text)
  const name = file.replace(/^.*\//, '').replace(/\.md$/, '')
  const kind = file.startsWith('.agents/goals/') ? 'goal' : 'spec'
  const archived = file.includes('/archive/')
  const all = seenLines(body)
  const bodyGoal = all.map((l) => /^(?:\*\*)?상위 목표(?:\*\*)?:(?:\*\*)?[ \t]*(.+)$/.exec(l)?.[1]).find(Boolean)
  const linked = bodyGoal && /\]\(([^)\s]+\.md)\)|`([^`]+\.md)`/.exec(bodyGoal)
  const { approved, date } = specApproval(text, updated)
  const brief = readBrief(body)
  const endLine = [...all].reverse().map((l) => /^끝:[ \t]*(.+)$/.exec(l)?.[1]).find(Boolean) ?? null
  const end = endLine && { date: ISO.exec(endLine)?.[0] ?? null, word: END_WORDS.find((w) => new RegExp(`(?:^|·)\\s*${w}(?=\\s|·|$|[(,.])`).test(endLine)) ?? null, text: plain(endLine) }
  // 옛 명세를 한 번 옮긴 줄: 「옮김: 날짜 · 사용자 확인만 남음 · C9 · C14」
  const movedLine = all.map((l) => /^옮김:[ \t]*(2026-12-24)[ \t]*·[ \t]*사용자 확인만 남음[ \t]*·[ \t]*(.+)$/.exec(l)).find(Boolean)
  const moved = movedLine && kind === 'spec' && Object.hasOwn(MOVED, name) && MOVED[name] === (movedLine[2].match(/C\d+[a-z]?/g) ?? []).join(' ') ? { date: movedLine[1], left: movedLine[2].match(/C\d+[a-z]?/g) ?? [] } : null
  const { list: conditions, unnumbered } = readConditions(specSection(body, '완료 조건'), moved?.left ?? [], pressed ?? {}, date, file, real)
  const design = kind === 'spec' && /^>?[ \t]*\*\*설계 참고(?:다)?\./m.test(all.join('\n'))

  const mine = kind === 'spec' ? specPrs(file, prs, date) : []
  const open = mine.filter((p) => p.state === 'open')
  const changed = approved && approvedText !== null ? changedAfterApproval(approvedText, text) : []
  const waits = conditions.filter((c) => c.user && !c.confirmed)
  // 사용자 확인 말고는 다 끝났다: 이때부터 사용자가 확인한다. 하나에 「아님」이라 해도 나머지는 이어서 확인할 수 있다
  const tryable = moved ? true : conditions.length > 0 && !unnumbered && conditions.every((c) => c.built && c.reviewed)
  // 사용자가 「아님」이라 한 조건이나, 다시 열어 [x]를 지운 조건이 있으면 다시 만드는 중이다
  const allBuilt = tryable && !conditions.some((c) => c.rejected || (c.confirmed && !c.checked))

  // 명세는 「승인할 내용」의 칸이 모두 있고 다른 에이전트가 자세한 글과 견준 뒤에만 「승인 기다림」이 된다. 목표는 견줄 것이 없다
  const compared = specCompare(text), compare = compared && { date: compared.date, commit: compared.commit, ok: compared.ok, text: compared.text,
    stale: compared.sum ? compared.sum !== comparedSum(text) : comparedText === null || !sameCompared(comparedText, text) }
  // 목표는 배경과 이유가 비면 승인하지 못한다 (명세 143). 승인한 뒤 비워도 같다
  const gaps = kind === 'goal' ? (archived ? [] : goalGaps(text, name)) : briefGaps(body, brief)
  const asks = !approved && !archived && !design && fields.status === '승인 기다림'
  const ready = !gaps.length && (kind === 'goal' || (!!compare?.ok && !compare.stale))

  let state
  if (design) state = null
  else if (archived) state = '완료'
  else if (!approved) state = asks && ready ? '승인 기다림' : '작성 중'
  else if (kind === 'goal' && gaps.length) state = '작성 중'
  else if (changed.length) state = '승인 기다림'
  else if (kind === 'goal') state = '승인함'
  else if (allBuilt && waits.length) state = '확인 기다림'
  // 어긋난 줄([x]를 지운 것)이나 확인하지 않은 줄이 있으면 allBuilt가 아니다. 열린 PR이 있으면 아직 일하는 중이다
  else if (allBuilt && !open.length) state = '완료'
  else state = mine.length || moved || conditions.some((c) => c.checked || c.rejected) ? '진행 중' : '승인함'

  if (pressed === null && !archived && (state === '완료' || state === '확인 기다림')) state = '진행 중'

  return {
    file, kind, archived, ...(pressed === null && { unread: true }),
    number: /^(\d+)-/.exec(name)?.[1] && kind === 'spec' ? Number(/^(\d+)-/.exec(name)[1]) : null,
    title: fields.title || firstHeading(body) || name,
    short: fields.short || null,
    area: areaNames(fields.area),
    goal: 'goal' in fields ? goalId(fields.goal) : goalId(linked ? linked[1] ?? linked[2] : null),
    meets: kind === 'spec' ? goalIds(fields.meets) : [],
    summary: fields.summary || firstSentence(specSection(body, '목표')),
    state, design,
    approved, approvedOn: date, changedSections: changed, gaps, asks, compare, end, moved,
    // countable: 번호 없는 조건이 있으면 셀 수 없다
    conditions: { list: conditions, total: conditions.length, done: conditions.filter((c) => c.done).length, unnumbered, countable: !unnumbered },
    brief,
    questions: archived ? [] : readQuestions(specSection(body, '정할 것'), brief),
    // 지금 사용자가 확인할 것: 레일 · 문서 홈 · 개발 현황 · 명세 화면이 모두 이것을 센다
    checks: pressed === null || archived || !approved || design || changed.length || !tryable ? [] : waits.filter((c) => !c.rejected).map((c) => ({ id: c.id, text: c.text })),
    paths: readPaths(specSection(body, '건드릴 영역')),
    prs: mine.map((p) => p.number),
    agents: open.map((p) => ({ pr: p.number, branch: p.branch, ...branchAgent(p.branch) })),
  }
}
