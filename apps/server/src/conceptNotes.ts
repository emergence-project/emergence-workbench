import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { readSubjects, validateSubjects } from './subjects.js'
import { hashOf, localDate, writeAtomic } from './fsutil.js'
import { ConflictError, WorkbenchError, assertRealInside } from './workbench.js'
import { t } from './i18n.js'
import { CONCEPT_TEMPLATE, conceptBaseName, conceptRecordTarget, frontMatter, topicKey } from '@rw/core'
import { changedFields, type ConceptInfo } from '@rw/core/contract/conceptInfo'
import { addComment } from './comments.js'

/**
 * Markdown 개념노트 — shared-library/concepts/<id>.md (2026-10-04 개념노트 재설계).
 * Study(Obsidian)의 Concept-Space를 옮겨 오고, 앞으로 앱이 원본을 맡는다.
 * - 머리말(YAML): title, aliases, subject(분류, "Mathematics › Graph Theory"), study(옮겨 온 Study 노트),
 *   checked { at, hash } (사람이 "확인함"을 누른 때와 그때 본문의 해시), locked(고치기 잠금, 에이전트도 고치지 않음).
 * - 본문: Markdown + KaTeX 수식. 기호 모음은 concepts/macros.tex 하나를 앱 화면과 PDF가 함께 쓴다.
 * - 상태는 손으로 매기지 않는다: "미완성"은 본문을 보고 자동으로, 사람이 하는 것은 "확인함" 하나.
 *   확인한 뒤 본문이 바뀌면 "확인 뒤 고침"이 된다.
 * 머리말을 고칠 때 본문 바이트는 그대로 둔다.
 */
export type { CheckState, ConceptMeta, ConceptMd } from '@rw/core/contract/concepts'
import type { CheckState, ConceptMeta, ConceptMd, ConceptMemo } from '@rw/core/contract/concepts'
import { libraryRecordsRoot } from './libraryRecordsDir.js'
import { MEMO_SUFFIX, conceptFileFor, libraryRel, scanConceptFiles } from './conceptFiles.js'
import { IMAGE, findVaultImage } from './vaultAssets.js'
import { hasStudy } from './studyIds.js'

export const CONCEPTS_DIR = 'concepts'
export const MACROS_FILE = 'concepts/macros.tex'

/** 머리말과 본문을 나눈다. 머리말이 없으면 본문 전체 */
export function splitFrontmatter(raw: string): { fm: Record<string, unknown>; fmText: string | null; body: string } {
  const f = frontMatter(raw)
  if (!f) return { fm: {}, fmText: null, body: raw }
  let fm: Record<string, unknown> = {}
  try { const v = YAML.parse(f.yaml); if (v && typeof v === 'object' && !Array.isArray(v)) fm = v as Record<string, unknown> } catch { /* 깨진 머리말은 비어 있는 것으로 */ }
  return { fm, fmText: f.yaml, body: f.body }
}

const strs = (v: unknown) => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).filter((a): a is string => typeof a === 'string' && !!a.trim()).map((a) => a.trim())
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)

const dayOf = (v: unknown): string | undefined => str(v) ?? (v instanceof Date ? v.toISOString().slice(0, 10) : undefined)
/** 머리말 checked에 적힌 확인한 날 */
export function reviewedAt(fm: Record<string, unknown>): string | undefined {
  const c = fm.checked
  return isRecord(c) ? dayOf(c.at) : undefined
}
/**
 * 머리말 checked에 적힌 기댄 글의 기록 (setReview가 적은 칸). 읽지 못한 줄은 뺀다.
 * marks가 없으면 그 칸을 적지 않은 확인이다: 기댄 글은 날짜(since ?? 확인한 날)로 견준다
 */
export function reviewLeans(fm: Record<string, unknown>): LeanRecord {
  const c = fm.checked
  if (!isRecord(c)) return {}
  const marks = (Array.isArray(c.leans) ? c.leans : []).flatMap((m: unknown): LeanMark[] => {
    if (!isRecord(m)) return []
    const hash = str(m.hash), note = str(m.note), project = str(m.project), concept = str(m.concept)
    if (!hash) return []
    return note ? [{ note, ...(project && { project }), hash }] : concept ? [{ concept, hash }] : []
  })
  const since = dayOf(c.leansAt)
  return { ...(marks.length && { marks }), ...(since && { since }) }
}

export function metaOf(fm: Record<string, unknown>, id: string): ConceptMeta {
  const c = fm.checked as Record<string, unknown> | undefined
  const at = reviewedAt(fm)
  return {
    title: str(fm.title) ?? id,
    aliases: strs(fm.aliases),
    subject: str(fm.subject),
    subjects: Array.isArray(fm.subjects) ? fm.subjects as string[] : [],
    study: str(fm.study),
    ...(str(fm.study_note) && { studyNote: str(fm.study_note) }),
    ...(isRecord(fm.study_of) && str(fm.study_of.id) && { studyOf: { id: str(fm.study_of.id)!, hash: str(fm.study_of.hash) ?? '' } }),
    checked: c && typeof c === 'object' && str(c.hash) ? { at: at ?? '', hash: str(c.hash)! } : undefined,
    locked: fm.locked === true,
    ...(fm.review === 'todo' && { review: 'todo' as const }),
    sources: strs(fm.sources),
    related: strs(fm.related).map((r) => r.replace(/^\[\[|\]\]$/g, '')),
    ...(fm.scope === 'shared' && { scope: 'shared' as const }),
    sourcesUnsorted: strs(fm.sources_unsorted),
  }
}

export const bodyHash = (body: string) => hashOf(body.replace(/\r\n/g, '\n').trim())

export function checkStateOf(meta: ConceptMeta, body: string): CheckState {
  if (!meta.checked) return 'none'
  return meta.checked.hash === bodyHash(body) ? 'ok' : 'changed'
}

const TODO = /\bTODO\b|\bTBD\b|\bFIXME\b|작성\s?중|작성\s?예정|\[!todo\]/i
/** 체크하지 않은 할 일 상자 (- [ ] · * [ ] · + [ ], 10/6 승인: TODO와 같은 갈래로 센다) */
const TASK = /^\s*[-*+]\s+\[ \]/
/** 미완성 이유 ①: 저장 값이자 판정 표시다. 화면에 보일 때만 번역한다(이 문자열을 바꾸면 빈 노트 판정이 꺼진다) */
export const EMPTY_NOTE = '제목·틀뿐'

/**
 * 미완성인 이유 (없으면 빈 배열). 기계적으로만 판단한다 (10/04 사용자 확인, 10/6 "지식 점검 기준"):
 * ① 노트 전체가 제목·틀뿐 ② 제목(#) 아래 본문이 빈 절 ③ TODO·작성 중 표시나 체크하지 않은 할 일 상자가 남음.
 * 코드 블록과 표시 수식 안은 보지 않는다. "맨 위에 무엇인지부터" 같은 내용 규칙은 공유 라이브러리 README(규칙 4)가 맡고
 * 여기서 판정하지 않는다 (예전 "Definition 절 없음"은 10/6에 뺐다: 내용 있는 노트 대부분이 걸리는 잡음).
 */
export function unfinishedReasons(body: string): string[] {
  const text = body.replace(/\r\n/g, '\n').replace(/```[\s\S]*?```/g, '[code]').replace(/\$\$[\s\S]+?\$\$/g, '[math]')
  const lines = text.split('\n')
  const heading = (l: string) => /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l)
  const prose = lines.filter((l) => !heading(l) && !/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(l)).join(' ').replace(/\s+/g, ' ').trim()
  if (prose.length < 40) return [EMPTY_NOTE]
  const out: string[] = []
  const empty: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const h = heading(lines[i]!)
    if (!h) continue
    const level = h[1]!.length
    let j = i + 1
    while (j < lines.length && !heading(lines[j]!) && !lines[j]!.trim()) j++
    const next = j < lines.length ? heading(lines[j]!) : null
    // 바로 다음이 같은 깊이 이상의 제목(또는 끝)이면 빈 절. 더 깊은 제목이면 그 아래를 본다
    if (j >= lines.length || (next && next[1]!.length <= level)) empty.push(h[2]!.trim() || '(제목 없음)')
  }
  if (empty.length) out.push(`빈 절: ${empty.join(', ')}`)
  if (lines.some((l) => TODO.test(l) || TASK.test(l))) out.push('TODO·작성 중 표시')
  return out
}

/** 출처가 있는가: 머리말 sources: 또는 본문 인용 [@키] (지식 점검 "출처 없음") */
export function hasSource(meta: Pick<ConceptMeta, 'sources'>, body: string): boolean {
  return meta.sources.length > 0 || inlineCites(body).length > 0
}

/** 개념노트 파일 경로 (에이전트 저장 커밋, agentCommit.ts). id → 파일은 conceptFiles.ts (명세 86: 라이브러리 안 경로 id) */
export function noteFile(lib: string | undefined, id: string): string {
  if (!lib) throw new WorkbenchError(404, t('공유 라이브러리가 설정되지 않았음', 'No shared library is set'))
  return conceptFileFor(lib, id)
}

export function conceptMdExists(lib: string | undefined, id: string): boolean {
  try { return fs.existsSync(noteFile(lib, id)) } catch { return false }
}

/** 주제가 지워진 공부 노트는 확인 전 개념노트로 읽는다 (명세 175): 파일의 study_note는 남아, 주제를 되살리면 다시 공부 노트다 */
export const withStudy = (meta: ConceptMeta, live: (study: string) => boolean): ConceptMeta => {
  if (!meta.studyNote || live(meta.studyNote)) return meta
  const { studyNote: _, ...rest } = meta
  return rest
}

function parse(lib: string, id: string, raw: string, file: string): ConceptMd {
  const { fm, body } = splitFrontmatter(raw)
  const meta = withStudy(metaOf(fm, conceptBaseName(id)), (s) => hasStudy(lib, s))
  const bodyLine = raw.slice(0, raw.length - body.length).split('\n').length
  return { id, file, meta, body, bodyLine, hash: hashOf(raw), unfinished: unfinishedReasons(body), checked: checkStateOf(meta, body) }
}

/** 라이브러리의 모든 개념노트 (읽는 범위는 conceptFiles.ts scanConceptFiles, skipDirs: 등록한 프로젝트 폴더) */
export function listConceptMd(lib: string | undefined, skipDirs: readonly string[] = []): (ConceptMd & { mtime: number })[] {
  if (!lib) return []
  return scanConceptFiles(lib, skipDirs).notes.flatMap((n) => {
    try { return [{ ...parse(lib, n.id, fs.readFileSync(n.file, 'utf8'), n.rel), mtime: fs.statSync(n.file).mtimeMs }] } catch { return [] }
  })
}

/** 본문의 [@키] (Pandoc 꼴: [@a; @b], [see @a, p. 3]) */
export function inlineCites(body: string): string[] {
  const keys: string[] = []
  // 코드·수식 안은 보지 않는다. \[@…]는 글자 그대로, [글](주소)는 링크
  const text = body.replace(/```[\s\S]*?```/g, '').replace(/\$\$[\s\S]+?\$\$/g, '').replace(/\$[^$\n]+\$/g, '')
  for (const m of text.matchAll(/(?<!\\)\[([^\[\]]*@[^\[\]]*)\](?!\()/g)) for (const k of m[1]!.matchAll(/(?:^|[\s;])-?@([A-Za-z0-9_:.\-]*[A-Za-z0-9_])/g)) if (!keys.includes(k[1]!)) keys.push(k[1]!)
  return keys
}

export function readConceptMd(lib: string | undefined, id: string): ConceptMd {
  const file = noteFile(lib, id)
  if (!fs.existsSync(file)) throw new WorkbenchError(404, t(`개념노트가 없음: ${id}`, `No such concept note: ${id}`))
  return { ...parse(lib!, id, fs.readFileSync(file, 'utf8'), libraryRel(lib!, file)), mtime: fs.statSync(file).mtimeMs }
}

/** 사본이 가리키는 개념노트 (명세 175, studyCopy.ts). 사본이 아니거나 그 개념노트가 없으면 null: 없으면 보통의 공부 노트로 다룬다 */
export function originalOf(lib: string | undefined, { meta: { studyOf } }: Pick<ConceptMd, 'meta'>): ConceptMd | null {
  return studyOf && conceptMdExists(lib, studyOf.id) ? readConceptMd(lib, studyOf.id) : null
}
export const onlyBack = () => new WorkbenchError(409, t('개념노트의 사본이라 원래 개념노트에만 반영합니다', 'This is a copy of a concept note. It can only go back into that note'))
/** 사본의 이름 · 확인함 · 자리는 원래 개념노트의 것이다: 따로 바꾸면 같은 개념노트가 둘이 된다 */
export function assertNotCopy(lib: string | undefined, id: string): void {
  if (conceptMdExists(lib, id) && originalOf(lib, readConceptMd(lib, id))) throw onlyBack()
}

/**
 * 본문만 고친다 (앱의 "고치기"). 머리말 글자는 그대로 둔다.
 * 잠긴 노트는 고치지 않고, baseHash가 지금 파일과 다르면 덮지 않는다.
 */
export function writeConceptBody(lib: string | undefined, id: string, body: string, baseHash: string): ConceptMd {
  const file = noteFile(lib, id)
  if (!fs.existsSync(file)) throw new WorkbenchError(404, t(`개념노트가 없음: ${id}`, `No such concept note: ${id}`))
  const raw = fs.readFileSync(file, 'utf8')
  if (hashOf(raw) !== baseHash) throw new ConflictError(t('다른 곳에서 파일이 바뀌어 저장하지 않았음. 다시 읽어 주세요', 'Not saved: the file was changed elsewhere. Read it again'), hashOf(raw))
  const { fm, body: old } = splitFrontmatter(raw)
  if (metaOf(fm, id).locked) throw new WorkbenchError(423, t('잠긴 노트는 고치지 않음. 잠금을 먼저 풀어 주세요', 'Locked notes are not changed. Unlock it first'))
  if (body === old) return parse(lib!, id, raw, libraryRel(lib!, file))
  const head = raw.slice(0, raw.length - old.length)
  const next = head + body
  writeAtomic(file, next)
  return parse(lib!, id, next, libraryRel(lib!, file))
}

/**
 * 머리말만 고친다 (본문 바이트는 그대로). baseHash가 지금 파일과 다르면 고치지 않는다 (바깥 수정을 덮지 않게).
 * 머리말의 다른 키와 순서는 YAML 문서로 읽어 그대로 둔다.
 */
export function patchFrontmatter(lib: string | undefined, id: string, baseHash: string, edit: (doc: YAML.Document, body: string) => string | void): ConceptMd {
  const file = noteFile(lib, id)
  if (!fs.existsSync(file)) throw new WorkbenchError(404, t(`개념노트가 없음: ${id}`, `No such concept note: ${id}`))
  const raw = fs.readFileSync(file, 'utf8')
  if (hashOf(raw) !== baseHash) throw new ConflictError(t('다른 곳에서 파일이 바뀌어 고치지 않았음. 다시 읽어 주세요', 'Not changed: the file was changed elsewhere. Read it again'), hashOf(raw))
  const { fmText, body } = splitFrontmatter(raw)
  const doc = YAML.parseDocument(fmText ?? '')
  if (doc.errors.length) throw new WorkbenchError(422, t('머리말을 읽지 못해 고치지 않았습니다', 'Not changed: could not read the front matter'))
  if (!YAML.isMap(doc.contents)) doc.contents = doc.createNode({}) as never
  const nextBody = edit(doc, body) ?? body
  const next = `---\n${doc.toString().replace(/\n*$/, '\n')}---\n${nextBody}`
  writeAtomic(file, next)
  return parse(lib!, id, next, libraryRel(lib!, file))
}

/** 머리말에서 수정 검토가 견주는 칸들 (글이 아닌 값은 뺀다) */
export const infoOf = (meta: ConceptMeta): ConceptInfo => ({ subjects: strs(meta.subjects), aliases: meta.aliases, related: meta.related, sources: meta.sources, scope: meta.scope ? [meta.scope] : [] })

/**
 * 본문과 정보 칸들을 한 번에 쓴다 (에이전트 고침과 그 검토, 12/23). 바뀐 칸만 머리말에 적고, 바뀐 칸이 없으면 머리말의 바이트를 건드리지 않는다.
 * 분류는 나무에 있는 것만 받는다. related는 [[ ]]로 적혀 있던 값이면 그 글 그대로 남긴다
 */
export function writeConceptWithInfo(lib: string | undefined, id: string, info: ConceptInfo, body: string, baseHash: string): ConceptMd {
  const { meta } = readConceptMd(lib, id)
  const fields = changedFields(infoOf(meta), info)
  if (!fields.length) return writeConceptBody(lib, id, body, baseHash)
  if (meta.locked) throw new WorkbenchError(423, t('잠긴 노트는 고치지 않음. 잠금을 먼저 풀어 주세요', 'Locked notes are not changed. Unlock it first'))
  if (fields.includes('subjects')) validateSubjects(lib, info.subjects)
  return patchFrontmatter(lib, id, baseHash, (doc) => {
    const head: { related?: unknown } | null = doc.toJS()
    const raw = strs(head?.related)
    for (const f of fields) {
      const values = f === 'related' ? info.related.map((v) => raw.find((r) => r === `[[${v}]]`) ?? v) : info[f]
      if (f === 'scope' && values.length) doc.set(f, 'shared')
      else if (values.length || f === 'subjects') doc.set(f, doc.createNode(values))
      else doc.delete(f)
    }
    return body
  })
}

/** Classification edits never rewrite body bytes or checked metadata. */
export function setConceptSubjects(lib: string | undefined, id: string, value: unknown, baseHash: string): ConceptMd {
  const subjects = validateSubjects(lib, value)
  return patchFrontmatter(lib, id, baseHash, (doc) => doc.set('subjects', doc.createNode(subjects)))
}

/** 지식 종류 (명세 165). 분류처럼 본문과 확인함을 건드리지 않는다 */
export const setConceptScope = (lib: string | undefined, id: string, shared: boolean, baseHash: string): ConceptMd =>
  patchFrontmatter(lib, id, baseHash, (doc) => { if (shared) doc.set('scope', 'shared'); else doc.delete('scope') })

/**
 * 사용자 확인 고르기 (10/4 사용자: "승인/검토 예정 등의 사용자 확인도 문서 정보에서 선택").
 * none: 표시 없음 · todo: 검토 예정(review: todo) · ok: 확인함(checked, 지금 본문 해시). 셋 중 하나만 머리말에 남긴다.
 */
export type ReviewChoice = 'none' | 'todo' | 'ok'
/**
 * 확인할 때 기댄 글(본문이 링크한 노트 · 개념노트) 하나와 그때의 본문 해시 (명세 156 C30, note.yaml `checked.leans`).
 * 날짜가 아니라 글로 견주려고 적는다: 확인한 날 안에 바뀐 글도 알린다. 프로젝트 노트에만 적는다
 */
export type LeanMark = { note: string; project?: string; hash: string } | { concept: string; hash: string }
/**
 * 확인할 때 함께 적는 것. marks = 기댄 글의 해시(비었으면 적지 않는다).
 * since = 해시가 없는 기댄 글을 견줄 날(`checked.leansAt`): 확인한 날만 옮길 때(에이전트의 제안을 승인) 앞의 날을 남긴다. 확인한 날과 같으면 적지 않는다
 */
export interface LeanRecord { marks?: LeanMark[]; since?: string }
/** 확인 상태를 머리말 문서에 적는다: 개념노트 머리말과 프로젝트 노트의 note.yaml이 같은 칸(checked · review)을 쓴다 (명세 70) */
export function setReview(doc: YAML.Document, choice: ReviewChoice, body: string, leans: LeanRecord = {}): void {
  const at = localDate()
  // 확인한 노트는 공부 노트가 아니다 (명세 175)
  if (choice === 'ok') {
    doc.set('checked', doc.createNode({ at, hash: bodyHash(body), ...(leans.marks?.length && { leans: leans.marks }), ...(leans.since && leans.since !== at && { leansAt: leans.since }) }))
    doc.delete('study_note'); doc.delete('study_of')
  }
  else doc.delete('checked')
  if (choice === 'todo') doc.set('review', 'todo')
  else doc.delete('review')
}

/** YAML 맵 (배열 · null이 아닌 객체) */
export function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

/** 머리말의 확인 상태 (setReview가 적은 칸을 읽는다): ok · changed는 지금 본문의 hash와 견준다 */
export function reviewOf(fm: Record<string, unknown>, body: string): 'none' | 'todo' | 'ok' | 'changed' {
  const c = fm.checked
  if (isRecord(c) && typeof c.hash === 'string' && c.hash.trim()) return c.hash.trim() === bodyHash(body) ? 'ok' : 'changed'
  return fm.review === 'todo' ? 'todo' : 'none'
}

/** 개념노트 제목으로 쓸 글: 앞뒤 빈칸을 뺀다. 비었거나 [[링크]]에 쓸 수 없는 글자(| # [ ])가 있으면 400 */
export function conceptTitleOf(title: string): string {
  const next = title.trim()
  if (!next || /[|#[\]\n]/.test(next) || !topicKey(next)) throw new WorkbenchError(400, t('제목에 링크로 쓸 수 없는 글자(| # [ ])가 있거나 비었습니다', 'The title is empty or has characters a link cannot hold (| # [ ])'))
  return next
}

/**
 * 제목 바꾸기의 머리말 고침 (명세 58): title을 새 제목으로, 옛 제목은 aliases 끝에 더해 옛 [[링크]]가 계속 이어지게 한다.
 * 새 제목이 별칭에 있었으면 별칭에서 뺀다. 잠긴 노트는 바꾸지 않는다(423). 개념노트 경로와 노트 문서 경로(docs.ts, 명세 70)가 함께 쓴다.
 * 본문 맨 앞 줄이 옛 제목의 "# 제목"이면 그 줄도 새 제목으로 바꾼 본문을 돌려준다(제목이 두 번 보이지 않게, 명세 83). 확인함이 그 본문 그대로였으면 확인함도 새 본문에 맞춘다.
 * exact를 주면(이름 바꾸기 되돌리기) 별칭을 그것으로 그대로 둔다.
 */
export function retitleConcept(doc: YAML.Document, id: string, next: string, body: string, exact?: string[]): string | undefined {
  const meta = metaOf(doc.toJS() ?? {}, id)
  if (meta.locked) throw new WorkbenchError(423, t('잠긴 노트는 고치지 않음. 잠금을 먼저 풀어 주세요', 'Locked notes are not changed. Unlock it first'))
  const old = meta.title
  if (old === next && !exact) return undefined
  const key = topicKey(next)
  const aliases = exact ? exact.map((a) => a.trim()).filter((a) => a && topicKey(a) !== key) : meta.aliases.filter((a) => topicKey(a) !== key)
  if (!exact && topicKey(old) !== key && !aliases.some((a) => topicKey(a) === topicKey(old))) aliases.push(old)
  doc.set('title', next)
  if (aliases.length) doc.set('aliases', doc.createNode(aliases))
  else doc.delete('aliases')
  return retitleBody(doc, meta, body, old, next)
}

/**
 * 개념노트 이름이 비었는지 (명세 58): 다른 노트가 이미 그 이름(제목 · 별칭)을 쓰면 409.
 * 머리줄 제목 고치기(/concepts/:id/title, 에이전트의 concept_edit도 이 길)와 노트 문서 이름 고치기(docs/head, 명세 70)가 같이 쓴다
 */
export function assertConceptTitleFree(hit: { id: string; title: string } | null | undefined, id: string, title: string): void {
  if (hit && hit.id !== id) throw new WorkbenchError(409, t(`「${title}」은 이미 다른 노트(${hit.title})의 이름이라 바꾸지 않았습니다`, `"${title}" is already the name of another note (${hit.title})`))
}

/** 제목 바꾸기 (명세 58). 다른 노트와 이름이 겹치는지는 부르는 쪽(색인)이 본다. aliases를 주면(이름 바꾸기 되돌리기) 별칭을 그것으로 둔다 */
export function setConceptTitle(lib: string | undefined, id: string, title: string, baseHash: string, exact?: string[]): ConceptMd {
  const next = conceptTitleOf(title)
  assertNotCopy(lib, id)
  return patchFrontmatter(lib, id, baseHash, (doc, body) => retitleConcept(doc, id, next, body, exact))
}

/** 본문 맨 앞의 "# 옛 제목" 줄을 "# 새 제목"으로. 그 줄이 없거나 다른 글이면 본문은 그대로(undefined) */
export function swapTitleLine(body: string, old: string, next: string): string | undefined {
  const head = /^(\s*#[ \t]+)(.+?)([ \t]*)(\r?\n|$)/.exec(body)
  if (!head || topicKey(head[2]!) !== topicKey(old)) return undefined
  return `${head[1]}${next}${head[3]}${head[4]}${body.slice(head[0].length)}`
}
function retitleBody(doc: YAML.Document, meta: ConceptMd['meta'], body: string, old: string, next: string): string | undefined {
  const out = swapTitleLine(body, old, next)
  if (out === undefined) return undefined
  // 확인함이 바꾸기 전 본문 그대로였으면 제목 줄만 바뀐 새 본문도 확인함으로 둔다
  if (meta.checked?.hash === bodyHash(body)) doc.set('checked', doc.createNode({ at: meta.checked.at, hash: bodyHash(out) }))
  return out
}

// ---------- 새 개념노트 (기본 양식) ----------

/**
 * 개념노트 기본 양식 (12/30 사용자, 명세 171): 요약 자리 → Definition(필수, 10/4) → Examples → Applications.
 * 성질 · 증명 · 방법 등 노트의 성격에 따라 더할 절은 라이브러리 README의 `## concepts/`가 정한다.
 * 정본은 core `CONCEPT_TEMPLATE` (명세 55): 화면의 「개념노트 틀」 명령과 같은 글.
 */
export { CONCEPT_TEMPLATE }

/** 새 Markdown 개념노트. Study에서 가져오면 원문은 본문이 아니라 옆 메모에 재료로 둔다 */
export function createConceptMd(lib: string | undefined, id: string, input: { title: string; study?: { path: string; text: string }; subject?: string; body?: string; fm?: Record<string, unknown> }): { id: string } {
  const file = noteFile(lib, id)
  if (fs.existsSync(file)) throw new WorkbenchError(409, t(`이미 있는 개념노트: ${id}`, `Concept note already exists: ${id}`))
  const idsModel = readSubjects(lib).enabled
  if (idsModel && input.fm?.subjects !== undefined) validateSubjects(lib, input.fm.subjects)
  const fields = { title: input.title, ...(input.subject && !idsModel && { subject: input.subject }), ...(input.study && { study: input.study.path }), ...input.fm } as Record<string, unknown>
  if (idsModel) { delete fields.subject; fields.subjects ??= [] }
  const fm = YAML.stringify(fields).trimEnd()
  fs.mkdirSync(path.dirname(file), { recursive: true })
  writeAtomic(file, `---\n${fm}\n---\n# ${input.title}\n\n${input.body ?? CONCEPT_TEMPLATE}`)
  // Study 원문은 개념노트 기록 카드로 (10/18 "지식 라이브러리도 같은 장치로"): 옮길 할 일 하나와 원문 메모 하나
  if (input.study) {
    const root = libraryRecordsRoot(lib!)
    const base = { title: `개념노트 ${input.title}`, source: libraryRel(lib!, file) }
    addComment(root, conceptRecordTarget(id), { ...base, kind: '할 일', text: 'Study 원문을 본문 양식으로 옮기기', src: 'app' })
    addComment(root, conceptRecordTarget(id), { ...base, kind: '메모', text: `Study 원문 (${input.study.path})\n\n${input.study.text.trim()}` })
  }
  return { id }
}

// ---------- 메모 (concepts/<id>.memo.md) ----------

/**
 * 노트마다 본문 밖에 두는 메모: 할 일(- [ ] …), 열린 질문, 코멘트, 작업 지침 (2026-10-04 사용자 코멘트: 지침·코멘트는 본문에 적지 않는다).
 * 본문·PDF·"미완성" 판단에 들어가지 않고, 노트가 잠겨도 고칠 수 있다. 비우면 파일을 지운다.
 */
export { MEMO_SUFFIX }

export type { ConceptMemo } from '@rw/core/contract/concepts'

function memoFile(lib: string | undefined, id: string): string {
  return noteFile(lib, id).replace(/\.md$/, MEMO_SUFFIX)
}

export function readConceptMemo(lib: string | undefined, id: string): ConceptMemo {
  if (!conceptMdExists(lib, id)) throw new WorkbenchError(404, t(`개념노트가 없음: ${id}`, `No such concept note: ${id}`))
  const file = memoFile(lib, id)
  const raw = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
  // 화면은 줄을 \n으로 나눠 하이라이트를 찾는다. 다른 편집기가 CRLF로 저장해도 하이라이트가 사라지지 않게 글은 \n으로 준다
  // (hash는 파일 그대로의 것이라 baseHash 확인은 바뀌지 않는다)
  return { id, text: raw.replace(/\r\n/g, '\n'), hash: hashOf(raw), exists: fs.existsSync(file) }
}

// ---------- 기호 모음 (concepts/macros.tex) ----------

/** {…} 하나를 읽는다 (중괄호 짝 맞춤). i는 '{' 위치 */
function group(s: string, i: number): { text: string; end: number } | null {
  if (s[i] !== '{') return null
  let depth = 0
  for (let j = i; j < s.length; j++) {
    const c = s[j]
    if (c === '\\') { j++; continue }
    if (c === '{') depth++
    else if (c === '}' && --depth === 0) return { text: s.slice(i + 1, j), end: j + 1 }
  }
  return null
}

/**
 * \newcommand·\renewcommand·\providecommand·\DeclareMathOperator 줄을 KaTeX macros로.
 * 인자 수([n])는 KaTeX가 정의 속 #n으로 알아서 센다. 주석(%)은 뺀다.
 */
export function parseMacros(tex: string): Record<string, string> {
  const s = tex.split('\n').map((l) => l.replace(/(?<!\\)%.*$/, '')).join('\n')
  const out: Record<string, string> = {}
  const re = /\\(newcommand|renewcommand|providecommand|DeclareMathOperator)(\*?)\s*/g
  let m: RegExpExecArray | null
  while ((m = re.exec(s))) {
    let i = re.lastIndex
    let name: string | undefined
    if (s[i] === '{') { const g = group(s, i); if (!g) continue; name = g.text.trim(); i = g.end } else { const n = /^\\[A-Za-z]+/.exec(s.slice(i)); if (!n) continue; name = n[0]; i += n[0].length }
    if (!name?.startsWith('\\')) continue
    while (/\s/.test(s[i] ?? '')) i++
    if (m[1] !== 'DeclareMathOperator') while (s[i] === '[') { const e = s.indexOf(']', i); if (e < 0) break; i = e + 1; while (/\s/.test(s[i] ?? '')) i++ }
    const body = group(s, i)
    if (!body) continue
    out[name] = m[1] === 'DeclareMathOperator' ? `\\operatorname${m[2] ? '*' : ''}{${body.text}}` : body.text
    re.lastIndex = body.end
  }
  return out
}

export function readMacros(lib: string | undefined): { file: string; exists: boolean; macros: Record<string, string> } {
  const abs = lib ? path.join(lib, MACROS_FILE) : ''
  const exists = !!lib && fs.existsSync(abs)
  return { file: MACROS_FILE, exists, macros: exists ? parseMacros(fs.readFileSync(abs, 'utf8')) : {} }
}

/** 개념노트 그림: concepts/attachments/<이름>에서 먼저, 없으면 라이브러리 어디서든 파일 이름으로 (옵시디언 첨부 폴더, 명세 86-7). 그림만 */
export function conceptAsset(lib: string | undefined, name: string): string | null {
  if (!lib || !IMAGE.test(name) || name.includes('/') || name.includes('\\') || name.includes('..')) return null
  const dir = path.join(lib, CONCEPTS_DIR, 'attachments')
  // 링크를 따라간 실제 파일도 attachments 안이어야 한다 (보안 검토 L1)
  if (fs.existsSync(path.join(dir, name))) { try { return assertRealInside(dir, path.join(dir, name), '') } catch { return null } }
  return findVaultImage(lib, name)
}
