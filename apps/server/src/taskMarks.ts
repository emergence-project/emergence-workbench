// 판정 때의 지문 (명세 107 PR 1, 규칙의 정본은 명세 102 절 6): 주장의 칸과 근거가 닿는 것마다 항목 하나를 적고, 열 때 지금과 견준다.
// - 계획(planClaim)은 동기다: 작업 · 실행 기록 · 서지 · 기록을 읽어 항목을 늘어놓고, 파일은 경로만 둔다. 해시(takePrint)만 비동기다.
// - 해시는 늘 파일 전체의 SHA-256이다. 크기 · 수정 시각을 믿고 해시를 건너뛰지 않는다.
// - 「바뀜」과 「비교 못 함」을 가른다. 기기마다 다른 것(git 밖 파일 · 라이브러리의 서지)이 없는 것은 바뀜으로 세지 않는다.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { blockKindName, blockTextKey } from '@rw/core'
import * as C from '@rw/core/contract/tasks'
import type { Claim, ClaimMark, ClaimMarks, MarkCheck, MarkItem } from '@rw/core/contract/tasks'
import { cachedRecordFile, recordFileNames } from './commentsRead.js'
import { fullPrint, shapeOf, type FullPrint, type NoPrint } from './filePrint.js'
import { isInside } from './fsutil.js'
import { git, GIT_TIMEOUT } from './git.js'
import { t as tl } from './i18n.js'
import { listMaterials, materialPath } from './materials.js'
import { blockReader } from './noteBlocks.js'
import { outputFile } from './outputs.js'
import { libraryBibEntries } from './papers.js'
import { ARCHIVE_DIR } from './recordArchive.js'
import { readAttempts } from './taskAttempts.js'
import { readFormat2 } from './taskReport2.js'
import { readRuns, reviewOld, runsPath } from './taskRuns.js'
import { suspectsOf, type SuspectCause, type Suspects } from './taskSuspects.js'
import type { Workbench } from './workbench.js'

/** 이 앱이 적고 견주는 지문의 판 */
export const MARK_VERSION = 1

type Why = NoPrint | 'not-found'
/** 지문 항목 하나의 지금 모습. abs가 있으면 해시할 파일 · 폴더다 */
interface Part { kind: MarkItem['kind']; ref?: string; path?: string; name: string; hash?: string; abs?: string; why?: Why; /** 문헌의 원문 파일: 판정 뒤에 생겨도 바뀜이 아니다 */ extra?: true }
/** 실행이 적어 둔 파일의 해시. 작업물은 output.yaml의 앞 12자다 */
interface Ran { run: string; abs: string; name: string; sha: string }
/**
 * 근거로 든 실행(ref)을 정정한 실행(by), 또는 다시 돌려 불일치가 난 검산(by, mismatch: 명세 110 C7). 판정 때 알던 것은 mark에 correction으로 적고, 모르던 것만 재확인 사유다.
 * hash로 하나하나를 가린다: 두 기기가 같은 실행 id를 만들 수 있다
 */
interface Correction { ref: string; by: string; at: string; hash: string; mismatch?: true; /** 증명 검토의 반론 (명세 110 C9): 실행이 아니라 주장에 붙어 ref가 비어 있다 */ objection?: true; /** 같은 근거에 기댄 주장(by)을 근거의 오류로 폐기함 (명세 180) */ discarded?: SuspectCause['why'] }
export interface ClaimPlan { id: string; parts: Part[]; superseded: Correction[]; ran: Ran[]; /** 지금 저장된 판정의 지문. 다른 화면이 먼저 판정했는지 가린다 */ judged: string }
export interface ClaimPrint extends ClaimPlan { /** 실행 뒤에 바뀐 파일 (ClaimMarks.drift) */ drift: { run: string; text: string }[]; /** 화면과 서버가 같은 것을 봤는지 견주는 값: 주장과 근거.판정.알던 폐기(-로 이음). seenOf로 푼다 */ seen: string; shapes: Map<string, string> }

const sha = (v: unknown) => createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v), 'utf8').digest('hex')
const short = (hash: string) => hash.slice(0, 16)
/** 판정의 지문. 이력의 수를 넣어, 바뀌었다가 같은 판정으로 돌아온 것도 가린다. sent-at은 앱이 의견을 보낸 뒤 적는 때라 넣지 않는다 */
const judgedOf = (c: Claim) => short(sha([c.verdict ?? '', c.discardWhy ?? '', c.reason ?? '', c.judgedAt ?? '', c.history?.length ?? 0]))
/** 화면이 보낸 seen을 푼다 */
export const seenOf = (seen: string) => { const [evidence, judged, dropped = ''] = seen.split('.'); return { evidence, judged, dropped: new Set(dropped.split('-')) } }
/** 화면이 보지 못한 폐기를 뺀다: 그대로 판정하면 mark에 적히지 않아 바로 「재확인 필요」로 보인다 (명세 180 C6) */
export const asSeen = (print: ClaimPrint, dropped: ReadonlySet<string>): ClaimPrint => ({ ...print, superseded: print.superseded.filter((s) => !s.discarded || dropped.has(short(s.hash))) })
/** 해시하는 동안 바뀌면 안 되는 것. 다른 주장의 폐기는 뺀다 */
export const planKey = (p: ClaimPlan | undefined) => JSON.stringify(p && { ...p, superseded: p.superseded.filter((s) => !s.discarded) })
/** 작업물은 새 판이 나오면 옛 판의 경로가 바뀐다: 파일 항목은 ref(작업물@판)가 있으면 그것으로 가린다 */
const keyOf = (i: Pick<Part, 'kind' | 'ref' | 'path'>) => `${i.kind}\0${i.kind === 'file' ? i.ref ?? i.path ?? '' : i.ref ?? ''}`
const josa = (word: string, a: string, b: string): string => {
  const last = word.at(-1) ?? ''
  const c = last.charCodeAt(0) - 0xac00
  if (c >= 0 && c < 11172) return c % 28 ? a : b
  return /[013678lmnr]/i.test(last) ? a : b
}

/** 한 작업의 근거를 찾는 곳들. 요청마다 새로 만들고, 쓰는 근거가 있을 때만 읽는다 */
function finders(wb: Workbench, taskId: string, library: string | undefined, fresh: boolean) {
  const lazy = <T>(make: () => T) => { let v: { v: T } | undefined; return () => (v ??= { v: make() }).v }
  const runs = lazy(() => {
    try { if (fs.existsSync(runsPath(wb, taskId))) fs.accessSync(runsPath(wb, taskId), fs.constants.R_OK); return readRuns(wb, taskId) } catch { return null }
  })
  const materials = lazy(() => { const sources = wb.readResearch().sources; return { sources, ...listMaterials(wb.root, sources) } })
  const records = lazy(() => {
    const out = new Map<string, string[]>()
    const dir = path.join(wb.root, 'comments')
    for (const d of [dir, path.join(dir, ARCHIVE_DIR)]) for (const n of recordFileNames(d)) {
      for (const c of cachedRecordFile(path.join(d, n))?.file.comments ?? []) out.set(c.id, [...(out.get(c.id) ?? []), c.body])
    }
    return out
  })
  /** 서지 항목: 저장소의 bib를 먼저, 없으면 라이브러리 */
  const bib = (ref: string) => {
    const want = ref.trim().replace(/^\[?@?/, '').replace(/\]$/, '')
    const doi = want.replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:)/i, '').toLowerCase()
    const arxiv = want.replace(/^(https?:\/\/arxiv\.org\/abs\/|arxiv:)/i, '').toLowerCase()
    return [...materials().bib, ...libraryBibEntries(library)].find((e) => e.key === want || e.doi?.toLowerCase() === doi || e.eprint?.toLowerCase() === arxiv)
  }
  /** 저장소 안의 원문 PDF. 라이브러리의 PDF는 저장소 밖이라 적을 경로가 없어 서지 정보만 견준다 */
  const original = (key: string): string | undefined => {
    const m = materials()
    const f = m.files.find((x) => path.basename(x.name) === `${key}.pdf`)
    return f ? materialPath(wb.root, f.name, m.sources) : undefined
  }
  const blocks = lazy(() => blockReader(wb, fresh))
  /** 이 주장에 대한 증명 검토의 반론. 그 대화가 정정(supersedes)한 것은 뺀다 */
  const objections = (claim: string) => { const all = runs()?.reviews ?? []; return all.filter((r) => r.claim === claim && r.result === 'objection' && !all.some((x) => x.supersedes === r.id && x.chat === r.chat)) }
  /** 3절의 글. 읽지 못하면 null */
  const process = lazy(() => { try { return readFormat2(wb, taskId).v2.sections?.process ?? null } catch { return null } })
  /** 근거의 오류로 폐기한 주장에서 번진 실행과 문헌. 그런 폐기가 없으면 시도 기록을 읽지 않는다 */
  const litKey = (ref: string) => bib(ref)?.key ?? ref.trim()
  const suspects = lazy((): Suspects | undefined => {
    let claims: readonly Claim[]
    try { claims = readFormat2(wb, taskId).v2.claims } catch { return undefined }
    return claims.some((c) => c.verdict === 'discard' && (c.discardWhy === 'method-error' || c.discardWhy === 'bad-data')) ? suspectsOf(claims, readAttempts(wb, taskId).attempts, litKey) : undefined
  })
  return { runs, records, bib, original, blocks, objections, process, suspects, litKey }
}

const isMore = (kind: MarkItem['kind']) => C.MARK_MORE_KINDS.includes(kind)
/** more에 적는 항목의 이름. 근거가 빠진 뒤에도 같은 이름을 보인다 */
const moreName = (kind: MarkItem['kind'], ref = '') => (ref === 'uses' ? tl('쓴 정리와 조건', 'Theorems used and their conditions') : kind === 'block' ? tl('블록의 글', 'Text of the block') : kind === 'block-ref' ? tl(`참조한 블록 ${ref}`, `Referenced block ${ref}`) : kind === 'level' ? tl(`문헌 ${ref}의 확인 수준`, `How far reference ${ref} was read`) : tl(`근거 ${ref}의 글`, `Note of evidence ${ref}`))
/** 근거의 글과 확인 수준 (비어 있지 않은 것만). 차례가 아니라 가리키는 id로 묶어, 근거의 차례만 바뀐 것을 바뀜으로 세지 않는다. 문헌과 추론의 글은 items의 note가 본다 */
function moreParts(claim: Claim): Part[] {
  const found = new Map<string, { kind: 'evidence-note' | 'level'; ref: string; values: string[] }>()
  const add = (kind: 'evidence-note' | 'level', ref: string, value: string | undefined) => {
    if (!value?.trim()) return
    const key = `${kind}\0${ref}`
    found.set(key, { kind, ref, values: [...(found.get(key)?.values ?? []), value] })
  }
  for (const e of claim.evidence) {
    const ref = e.ref?.trim()
    if (!ref || e.kind === 'reason') continue
    if (e.kind === 'lit') add('level', ref, e.level); else add('evidence-note', ref, e.note)
  }
  return [...found.values()].map(({ kind, ref, values }) => ({ kind, ref, name: moreName(kind, ref), hash: sha(values.length === 1 ? values[0] : [...values].sort()) }))
}

/** 블록의 글의 지문 */
export const blockHash = (body: string): string => sha(blockTextKey(body))
/** 주장이 가리키는 노트의 블록과, 그 뜻이 기대는 블록 (명세 123). 글만 본다: 제목 · 태그 · 색 · 참조 줄은 뜻을 바꾸지 않는다 */
function blockParts(claim: Claim, find: ReturnType<typeof finders>): Part[] {
  if (!claim.block) return []
  const all = find.blocks(), own = all.find(claim.block)
  const base = { kind: 'block' as const, ref: claim.block, name: moreName('block') }
  if (!own) return [{ ...base, why: 'not-found' }]
  return [{ ...base, hash: blockHash(own.body) }, ...all.behind(own).map(({ label, block: b }): Part => (b
    ? { kind: 'block-ref', ref: label, name: tl(`참조한 ${blockKindName(b.kind)} (${b.title || label})`, `Referenced ${blockKindName(b.kind)} (${b.title || label})`), hash: blockHash(b.body) }
    : { kind: 'block-ref', ref: label, name: moreName('block-ref', label), why: 'not-found' }))]
}

/** 쓴 정리와 그 조건. 그 정리가 노트의 블록이면 블록의 글도 본다: 문장이 바뀌면 조건을 다시 확인해야 한다 */
function useParts(claim: Claim, find: ReturnType<typeof finders>): Part[] {
  if (!claim.uses?.length) return []
  const all = find.blocks()
  return [{ kind: 'evidence-note', ref: 'uses', name: tl('쓴 정리와 조건', 'Theorems used and their conditions'), hash: sha(claim.uses) },
    ...claim.uses.flatMap((u): Part[] => { const b = all.find(u.theorem); return b ? [{ kind: 'block-ref', ref: u.theorem, name: tl(`쓴 ${blockKindName(b.kind)} (${b.title || u.theorem})`, `Used ${blockKindName(b.kind)} (${b.title || u.theorem})`), hash: blockHash(b.body) }] : [] })]
}

const litHash = (e: { key: string; doi?: string | undefined; eprint?: string | undefined } | undefined) => sha(['lit', e?.key ?? null, e?.doi ?? null, e?.eprint ?? null])

/** 주장 하나의 항목들 (파일은 아직 해시하지 않는다) */
function planOne(wb: Workbench, taskId: string, claim: Claim, find: ReturnType<typeof finders>): ClaimPlan {
  const parts: Part[] = [
    { kind: 'statement', name: tl('주장 문장', 'Claim statement'), hash: sha(claim.statement) },
    { kind: 'condition', name: tl('조건', 'Condition'), hash: sha(claim.condition ?? '') },
    { kind: 'question', name: tl('판정할 것', 'What to judge'), hash: sha(claim.question ?? '') },
    { kind: 'negative', name: tl('「안 됨」 표시', '"Does not work" mark'), hash: sha(String(claim.negative === true)) },
  ]
  const superseded: ClaimPlan['superseded'] = []
  const ran: Ran[] = []
  const rel = (abs: string) => path.relative(wb.codeRepo, abs).split(path.sep).join('/')
  const file = (raw: string) => {
    const abs = path.resolve(wb.codeRepo, raw)
    // 저장소 밖 경로는 읽지 않는다
    if (path.isAbsolute(raw) || !isInside(wb.codeRepo, abs)) parts.push({ kind: 'file', path: raw, name: path.basename(raw), why: 'no-access' })
    else parts.push({ kind: 'file', path: rel(abs), name: path.basename(abs), abs })
  }
  claim.evidence.forEach((e, i) => {
    const ref = e.ref?.trim()
    const note = () => parts.push({ kind: 'note', ref: String(i + 1), name: tl(`근거 ${i + 1}의 글`, `Note of evidence ${i + 1}`), hash: sha(e.note ?? '') })
    if (e.kind === 'reason' || !ref) { note(); return }
    if (e.kind === 'run') {
      const name = tl(`실행 ${ref}`, `Run ${ref}`)
      const all = find.runs()
      const lines = all?.lines.get(ref)
      if (!all || !lines) { parts.push({ kind: 'run', ref, name, why: all ? 'not-found' : 'no-access' }); return }
      // 두 기기가 같은 id를 만들었으면 그 줄을 모두 본다 (합친 차례와 상관없이)
      parts.push({ kind: 'run', ref, name, hash: sha(lines.length === 1 ? lines[0] : [...lines].sort()) })
      for (const r of all.runs) if (r.supersedes === ref) superseded.push({ ref, by: r.id, at: r.at, hash: sha(['correction', r.id, r.requestId, ref]) })
      // 불일치한 검산: 나중의 일치가 지우지 않는다. 그 검산을 정정(supersedes)하면 빠진다
      for (const r of all.runs) if (r.checks?.taskId === taskId && r.checks.runId === ref && r.checks.result === 'mismatch' && !all.runs.some((x) => x.supersedes === r.id)) superseded.push({ ref, by: r.id, at: r.at, hash: sha(['mismatch', r.id, r.requestId, ref]), mismatch: true })
      /** 서버가 적은 해시만 견준다: 에이전트가 경로#sha로 보낸 짧은 값은 무엇의 해시인지 모른다. 같은 번호의 실행이 둘이면 어느 실행인지 모른다 */
      const recorded = (raw: string, name: string, hash: string | undefined) => {
        const abs = path.resolve(wb.codeRepo, raw)
        if (hash && lines.length === 1 && !path.isAbsolute(raw) && isInside(wb.codeRepo, abs)) ran.push({ run: ref, abs, name, sha: hash })
      }
      for (const r of all.runs.filter((x) => x.id === ref)) {
        for (const o of r.out ?? []) {
          if (o.output === undefined) { if (o.path) { file(o.path); recorded(o.path, path.basename(o.path), o.sha) } continue }
          const id = o.version === undefined ? o.output : `${o.output}@${o.version}`
          let abs: string | undefined
          try { if (o.version !== undefined) abs = outputFile(wb, o.output, o.version) } catch { /* 이 컴퓨터에 그 판의 파일이 없다 */ }
          const at = abs && rel(abs)
          parts.push({ kind: 'file', ref: id, name: tl(`작업물 ${id}`, `Output ${id}`), ...(abs && at && !at.startsWith('..') ? { path: at, abs } : { why: 'missing' }) })
          if (at) recorded(at, tl(`작업물 ${id}`, `Output ${id}`), o.sha)
        }
        for (const x of r.in ?? []) {
          const raw = x.replace(/#[0-9a-f]{7,64}$/i, '')
          file(raw)
          recorded(raw, path.basename(raw), /#([0-9a-f]{64})$/.exec(x)?.[1])
        }
      }
      return
    }
    if (e.kind === 'lit') {
      const entry = find.bib(ref)
      parts.push({ kind: 'lit', ref, name: tl(`문헌 ${ref}`, `Reference ${ref}`), hash: litHash(entry), ...(entry ? {} : { why: 'not-found' }) })
      // 쪽 · 식 번호 · 판은 근거의 note에 적힌다 (task_report의 안내)
      if (e.note?.trim()) note()
      const pdf = entry && find.original(entry.key)
      if (pdf) parts.push({ kind: 'file', path: rel(pdf), name: path.basename(pdf), abs: pdf, extra: true })
      return
    }
    const name = tl(`기록 ${ref}`, `Record ${ref}`)
    try {
      const all = find.records()
      const id = all.has(ref) ? ref : ref.split(/[/#:\s]+/).at(-1) ?? ref
      const bodies = all.get(id)
      parts.push(bodies ? { kind: 'record', ref, name, hash: sha(bodies.length === 1 ? bodies[0] : [...bodies].sort()) } : { kind: 'record', ref, name, why: 'not-found' })
    } catch { parts.push({ kind: 'record', ref, name, why: 'no-access' }) }
  })
  // 증명 검토의 반론: 검산 불일치와 같은 규칙이다. 그 뒤 주장 · 조건 · 증명이 바뀌었으면 옛 글을 본 것이라 세지 않는다
  for (const r of find.objections(claim.id)) if (!reviewOld(r, claim, find.process())) superseded.push({ ref: '', by: r.id, at: r.at, hash: sha(['objection', r.id, r.requestId, claim.id]), objection: true })
  // 근거의 오류로 폐기한 다른 주장과 근거를 함께 쓴다 (명세 180 C6)
  const bad = find.suspects()
  if (bad) for (const e of claim.evidence) {
    const ref = e.ref?.trim()
    const causes = !ref ? undefined : e.kind === 'run' ? bad.runs.get(ref) : e.kind === 'lit' ? bad.lits.get(find.litKey(ref)) : undefined
    for (const c of causes ?? []) if (c.claim !== claim.id && !superseded.some((s) => s.discarded && s.ref === ref && s.by === c.claim)) superseded.push({ ref: ref ?? '', by: c.claim, at: c.at, hash: sha(['discarded', c.claim, c.why, c.at, ref]), discarded: c.why })
  }
  parts.push(...moreParts(claim), ...blockParts(claim, find), ...useParts(claim, find))
  const seen = new Set<string>()
  return { id: claim.id, parts: parts.filter((p) => !seen.has(keyOf(p)) && !!seen.add(keyOf(p))), superseded, ran, judged: judgedOf(claim) }
}

/** 주장들의 항목. 동기라 부르는 쪽이 저장 직전에 다시 불러 그사이 바뀐 것을 가린다. fresh = 판정 직전: 노트를 캐시 없이 읽어 옛 글의 지문을 적지 않는다 */
export function planClaims(wb: Workbench, taskId: string, claims: readonly Claim[], library: string | undefined, fresh = false): ClaimPlan[] {
  const find = finders(wb, taskId, library, fresh)
  return claims.map((c) => planOne(wb, taskId, c, find))
}

/** 화면을 여럿 열어도 같은 큰 파일을 동시에 여러 번 읽지 않게: 지금 읽는 중인 것만 함께 쓴다 (다 읽으면 버린다) */
const reading = new Map<string, Promise<FullPrint>>()
/** The files one request hashed (absolute path -> print). See takePrints */
export type Prints = Map<string, FullPrint>

/**
 * 파일을 해시해 지문을 만든다. 한 요청 안에서 같은 파일은 한 번만 읽고, 하나씩 차례로 읽는다.
 * fresh = 판정 직전: 앞서 시작한 읽기를 쓰지 않고 처음부터 읽는다.
 * shared = the files this request already hashed. A request that calls this several times passes one map, so it hashes each file once.
 * The map must not outlive the request: it is not a cache between requests (spec 102 section 6). The verdict path (fresh) never uses it.
 */
export async function takePrints(plans: readonly ClaimPlan[], fresh = false, shared?: Prints): Promise<ClaimPrint[]> {
  const done: Prints = (!fresh && shared) || new Map()
  const print = async (abs: string): Promise<FullPrint> => {
    const had = done.get(abs)
    if (had) return had
    const going = fresh ? undefined : reading.get(abs)
    const p = going ?? fullPrint(abs)
    if (!going && !fresh) { reading.set(abs, p); void p.finally(() => reading.delete(abs)) }
    const r = await p
    done.set(abs, r)
    return r
  }
  const out: ClaimPrint[] = []
  for (const plan of plans) {
    const shapes = new Map<string, string>()
    const parts: Part[] = []
    for (const part of plan.parts) {
      if (!part.abs) { parts.push(part); continue }
      const r = await print(part.abs)
      for (const [f, s] of r.shapes) shapes.set(f, s)
      parts.push({ ...part, ...(r.hash ? { hash: r.hash } : { why: r.why ?? 'no-access' }) })
    }
    // 폴더 · 없는 파일은 실행이 적은 해시와 견줄 수 없다 (shapes에 그 경로가 있으면 보통 파일이다)
    const moved = plan.ran.filter((r) => { const p = done.get(r.abs); return !!p?.hash && p.shapes.has(r.abs) && !p.hash.startsWith(r.sha) })
    const drift = [...new Map(moved.map((r) => [`${r.run}\0${r.name}`, { run: r.run, text: tl(`실행 뒤 ${r.name}${josa(r.name, '이', '가')} 바뀜`, `${r.name} changed after the run`) }])).values()]
    out.push({ ...plan, parts, drift, shapes, seen: [sha([parts.map((p) => [keyOf(p), p.hash ?? '', p.why ?? '']), plan.superseded.filter((s) => !s.discarded).map((s) => s.hash)]), plan.judged, plan.superseded.filter((s) => s.discarded).map((s) => short(s.hash)).join('-')].join('.') })
  }
  return out
}

/** 해시한 파일들이 읽은 뒤에도 그대로인가 (판정을 적기 직전에 본다) */
export function unmoved(print: ClaimPrint): boolean {
  for (const [f, s] of print.shapes) { try { if (shapeOf(fs.statSync(f)) !== s) return false } catch { return false } }
  return true
}

/** git이 추적하는 경로들 (파일, 또는 추적하는 파일이 든 폴더). git을 부르지 못하면 빈 집합: 없는 파일을 바뀜으로 세지 않는 쪽 */
export async function trackedPaths(repo: string, paths: readonly string[]): Promise<Set<string>> {
  const out = new Set<string>()
  for (let i = 0; i < paths.length; i += 200) {
    const some = paths.slice(i, i + 200)
    let listed: string[]
    try { listed = (await git(repo, ['--literal-pathspecs', 'ls-files', '-z', '--', ...some], { timeout: GIT_TIMEOUT.read })).split('\0').filter(Boolean).map((p) => p.normalize('NFC')) } catch { return out }
    for (const p of some) { const n = p.normalize('NFC'); if (listed.some((l) => l === n || l.startsWith(`${n}/`))) out.add(p) }
  }
  return out
}
export const filePaths = (print: ClaimPrint): string[] => print.parts.flatMap((p) => (p.kind === 'file' && p.path && p.abs ? [p.path] : []))

/** 판정과 함께 적을 mark. 지문을 내지 못한 항목은 hash 없이 skip으로 남긴다 */
export function markOf(print: ClaimPrint, tracked: ReadonlySet<string>, at: string): ClaimMark {
  const items = print.parts.map((p): MarkItem => C.MarkItem.parse({
    kind: p.kind, ...(p.ref !== undefined ? { ref: p.ref } : {}), ...(p.path !== undefined ? { path: p.path } : {}),
    ...(p.hash ? { hash: p.hash } : { skip: p.why === 'too-many' ? 'too-many' : 'no-access' }),
    ...(p.kind === 'file' ? { git: p.path !== undefined && tracked.has(p.path) } : {}),
  }))
  // 그때 알던 정정과 검산 불일치. 시각(분 단위 · 그 기기의 시간대)으로는 판정의 앞뒤를 가리지 못한다
  const known = [...new Map(print.superseded.map((s) => [s.hash, { kind: 'correction' as const, ref: s.by, hash: s.hash }])).values()]
  // 판은 1 그대로다: 옛 판의 앱도 items를 견준다. 옛 판이 모르는 종류만 more에 둔다 (비어도 적는다: 칸이 있다는 것이 「그때 보았다」는 표시다)
  return { version: MARK_VERSION, at, items: items.filter((i) => !isMore(i.kind)), more: [...items.filter((i) => isMore(i.kind)), ...known] }
}

const unableText = (why: 'absent' | 'no-mark' | 'no-access' | 'too-many' | 'not-found', name: string): string => ({
  absent: tl(`이 기기에 파일 없음 · ${name}`, `File not on this device · ${name}`),
  'no-mark': tl(`비교 못 함 · 판정 때 지문 없음 · ${name}`, `Cannot compare · no fingerprint at the verdict · ${name}`),
  'no-access': tl(`비교 못 함 · 읽지 못함 · ${name}`, `Cannot compare · cannot be read · ${name}`),
  'too-many': tl(`비교 못 함 · 파일이 300개를 넘는 폴더 · ${name}`, `Cannot compare · folder with more than 300 files · ${name}`),
  'not-found': tl(`비교 못 함 · 이 기기에서 찾지 못함 · ${name}`, `Cannot compare · not found on this device · ${name}`),
})[why]
const changedText = (why: 'edited' | 'superseded' | 'gone' | 'added' | 'removed', name: string): string => {
  const s = `${name}${josa(name, '이', '가')}`
  return { edited: tl(`${s} 바뀜`, `${name} changed`), superseded: tl(`${s} 정정됨`, `${name} was corrected`), gone: tl(`${s} 없어짐`, `${name} is gone`), added: tl(`${s} 더해짐`, `${name} was added`), removed: tl(`${s} 근거에서 빠짐`, `${name} was removed from the evidence`) }[why]
}

/** 저장된 항목 이름: 지금 주장에 없는 항목도 이름을 보인다 */
const nameOf = (i: MarkItem): string => (i.kind === 'file' ? (i.ref ? tl(`작업물 ${i.ref}`, `Output ${i.ref}`) : path.posix.basename(i.path ?? ''))
  : i.kind === 'run' ? tl(`실행 ${i.ref}`, `Run ${i.ref}`) : i.kind === 'lit' ? tl(`문헌 ${i.ref}`, `Reference ${i.ref}`)
  : isMore(i.kind) ? moreName(i.kind, i.ref) : i.kind === 'record' ? tl(`기록 ${i.ref}`, `Record ${i.ref}`) : tl(`근거 ${i.ref}의 글`, `Note of evidence ${i.ref}`))

const suspectText = (s: Correction, name: string): string => (s.discarded === 'bad-data'
  ? tl(`${name}의 원자료를 믿기 어려움 · ${s.by} 폐기`, `The raw data of ${name} is not reliable · ${s.by} dropped`)
  : tl(`${name}의 계산 방법에 오류가 있음 · ${s.by} 폐기`, `The method of ${name} has an error · ${s.by} dropped`))

/** 승인하거나 기각한 주장의 지문을 지금과 견준다. 그 밖의 주장은 지금 지문만 돌려준다 (의견을 보냄 · 멈춤 · 폐기는 바뀌어도 표시하지 않는다) */
export function compareMark(wb: Workbench, claim: Claim, print: ClaimPrint): ClaimMarks {
  const suspect = claim.verdict === 'discard' ? [] : print.superseded.flatMap((s) => (s.discarded ? [{ ref: s.ref, claim: s.by, why: s.discarded, text: suspectText(s, print.parts.find((p) => p.ref === s.ref && (p.kind === 'run' || p.kind === 'lit'))?.name ?? s.ref) }] : []))
  return { ...compare(wb, claim, print), ...(print.drift.length ? { drift: print.drift } : {}), ...(suspect.length ? { suspect } : {}) }
}
function compare(wb: Workbench, claim: Claim, print: ClaimPrint): ClaimMarks {
  const base = (p: Pick<Part, 'kind' | 'ref' | 'path'>, name: string, hash: string | undefined) => ({ kind: p.kind, ...(p.ref !== undefined ? { ref: p.ref } : {}), ...(p.path !== undefined ? { path: p.path } : {}), name, ...(hash ? { hash } : {}) })
  const plain = (): MarkCheck[] => print.parts.map((p) => {
    if (!p.why || (p.kind === 'lit' && p.hash)) return base(p, p.name, p.hash)
    const why = p.why === 'missing' ? 'absent' : p.why
    return { ...base(p, p.name, p.hash), why, text: unableText(why, p.name) }
  })
  if (claim.verdict !== 'approve' && claim.verdict !== 'reject') return { id: claim.id, seen: print.seen, items: plain() }
  const whole = (text: string): ClaimMarks => ({ id: claim.id, seen: print.seen, result: 'unable', text, items: plain() })
  const mark = claim.mark
  if (!mark) return whole(tl('비교 못 함 · 판정 때 지문 없음', 'Cannot compare · no fingerprint at the verdict'))
  const parsed = mark.version === MARK_VERSION ? C.MarkItem.array().safeParse([...mark.items, ...(mark.more ?? [])]) : undefined
  if (!parsed?.success) return whole(tl('비교 못 함 · 이 앱이 모르는 지문의 판', 'Cannot compare · this app does not know the fingerprint version'))

  const stored = parsed.data.filter((i) => i.kind !== 'correction')
  const known = new Set(parsed.data.flatMap((i) => (i.kind === 'correction' && i.hash ? [i.hash] : [])))
  /** 판정 뒤에 안 정정인가. 알던 정정을 적지 않은 옛 지문(more 없음)만 시각으로 가린다 */
  const fresh = (s: Correction) => (mark.more ? !known.has(s.hash) : !mark.at || s.at >= mark.at)
  const now = new Map(print.parts.map((p) => [keyOf(p), p]))
  // 참조 줄에서 뺀 블록은 견주지 않는다: 판정한 글은 그대로다
  const items = stored.filter((i) => i.kind !== 'block-ref' || now.has(keyOf(i))).map((i): MarkCheck => {
    const cur = now.get(keyOf(i))
    const name = cur?.name ?? nameOf(i)
    const row = base(i, name, i.hash)
    const changed = (why: Parameters<typeof changedText>[0]): MarkCheck => ({ ...row, now: 'changed', why, text: changedText(why, name) })
    const unable = (why: Parameters<typeof unableText>[0]): MarkCheck => ({ ...row, now: 'unable', why, text: unableText(why, name) })
    // git이 추적하던 파일이 없으면 바뀜, git 밖 파일이 없으면 이 기기에 없을 뿐이다
    const missing = () => (i.git ? changed('gone') : unable('absent'))
    const news = i.kind === 'run' || i.kind === 'lit' ? print.superseded.filter((s) => s.ref === i.ref && fresh(s)) : []
    if (news.some((s) => !s.mismatch && !s.discarded)) return changed('superseded')
    const bad = news.find((s) => s.discarded)
    if (bad) return { ...row, now: 'changed', why: 'discarded', text: suspectText(bad, name) }
    if (news.length) { const by = [...new Set(news.map((s) => s.by))].join(', '); return { ...row, now: 'changed', why: 'mismatch', text: tl(`검산 불일치 · ${by}${josa(by, '을', '를')} ${i.ref ?? ''}에 대조`, `Check mismatch · ${by} against ${i.ref ?? ''}`) } }
    if (!cur) {
      if (i.kind === 'file' && i.path && !path.isAbsolute(i.path)) {
        const abs = path.resolve(wb.codeRepo, i.path)
        if (isInside(wb.codeRepo, abs) && !fs.existsSync(abs)) return missing()
      }
      return changed(isMore(i.kind) ? 'gone' : 'removed')
    }
    if (i.skip) return cur.why === 'missing' ? unable('absent') : i.skip === 'too-many' ? unable('too-many') : cur.why ? unable(cur.why) : unable('no-mark')
    if (i.kind === 'lit') {
      if (i.hash === cur.hash) return { ...row, now: 'match' }
      // 서지가 없는 기기(라이브러리를 연결하지 않음)를 바뀜으로 세지 않는다. 판정 때 서지가 없던 문헌은 id만 견준 것이다
      return cur.why === 'not-found' ? unable('not-found') : i.hash === litHash(undefined) ? { ...row, now: 'match' } : changed('edited')
    }
    if (cur.why === 'missing') return missing()
    // 블록이 이 기기의 노트에 없을 수 있다(다른 브랜치 · 지움). 판정한 글이 바뀐 것은 아니다
    if (cur.why === 'not-found') return i.kind === 'block' ? unable('not-found') : changed('gone')
    if (cur.why) return unable(cur.why)
    return i.hash === cur.hash ? { ...row, now: 'match' } : changed('edited')
  })
  const had = new Set(stored.map(keyOf))
  for (const p of print.parts) if (!had.has(keyOf(p)) && !p.extra && p.kind !== 'block-ref') {
    // more가 없는 옛 지문: 판정 때 이 글을 적어 두지 않았으니 바뀌었는지 모른다
    if ((isMore(p.kind) && !mark.more) || p.kind === 'block') items.push({ ...base(p, p.name, p.hash), now: 'unable', why: 'no-mark', text: unableText('no-mark', p.name) })
    else items.push({ ...base(p, p.name, p.hash), now: 'changed', why: 'added', text: changedText('added', p.name) })
  }
  for (const s of print.superseded) if (s.objection && fresh(s)) items.push({ kind: 'correction', ref: s.by, name: tl(`증명 검토 ${s.by}`, `Proof review ${s.by}`), hash: s.hash, now: 'changed', why: 'objection', text: tl(`증명 검토 반론 있음 · ${s.by}`, `Proof review found an objection · ${s.by}`) })
  const result = items.some((i) => i.now === 'changed') ? 'changed' : items.some((i) => i.now === 'unable') ? 'unable' : 'match'
  return { id: claim.id, seen: print.seen, result, items }
}
