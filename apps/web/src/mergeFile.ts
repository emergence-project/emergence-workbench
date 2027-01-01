/**
 * 병합 편집기(MergeView.tsx)가 여는 파일 하나와, 고르던 것의 보존.
 * 문서마다 다른 것(읽기 · 저장 · 장 나누기)은 MergeFile이 주고, 견주기와 화면은 모든 문서가 함께 쓴다 (공부 주제 studyMerge.ts, 작업물 outputMerge.ts).
 * 비교를 열거나 파일을 넘기는 것만으로는 저장하지 않는다: 고른 것과 직접 고친 것은 이 브라우저에만 남는다
 */
import type { FileSaved } from '@rw/core/contract/history'
import type { Attach, OutputRow } from './api'
import { t } from './i18n'
import type { LinkMarkKind } from './linkMark'
import { chunksOf, compose, isOpen, linesOf, rebase, sectionsOf, type Chunk, type Mark, type Part, type Pick, type Section, type Sides, type SplitRule } from './mergeText'
import { like } from './store'
import { keptDrafts, type DraftTimes } from './unsent'

export interface MergeRead {
  /** 저장본의 지금 hash: 저장할 때 다시 확인한다 */
  hash: string
  /** 내 초안의 이름표: 초안이 달라지면 고르던 것을 잇지 않고 새로 견준다 */
  draft: string
  sides: Sides
}
/** 결과의 그 줄이 속한 장이 저장본의 몇 번째 장이었나 (저장본에 없던 장이면 undefined) */
export type PartAt = (line: number) => number | undefined
export interface MergeCheck { /** 저장할 수 없는 줄 (0부터) */ bad?: { line: number; say: string }; /** 저장하면 일어날 일 가운데 꼭 알릴 것 */ note?: string }

/** 두 글이 언제 · 누구의 것인지. 모르는 것은 비운다 (MergeAbout.tsx) */
export interface MergeAbout {
  /** 저장본: 저장한 때(ms)와 고친 이. 커밋 전이면 누가 고쳤는지 남지 않는다 */
  saved?: { at: number; by?: string; git?: FileSaved['git'] }
  mine?: DraftTimes
}

/** 작업물을 만든 대화를 아는 칸 */
interface Maker { chat?: OutputRow['chat']; versions: OutputRow['versions'] }

export interface MergeFile {
  /** 앱에서 하나뿐인 이름: 고르던 것을 이 이름으로 남긴다 */
  key: string
  title: string
  chip: { kind: LinkMarkKind } | { path: string }
  /** 옆 대화에 붙일 때의 경로 (프로젝트 폴더에서) */
  path: string
  /** 옆에 둘 대화가 있는 곳. output이면 그것을 만든 대화가 먼저다 (MergeGallery.tsx) */
  talk: { rid: string; output?: Maker }
  rule?: SplitRule
  /** 둘 다 넣을 수 있는 토막인가. 없으면 늘 그렇다 */
  both?(c: Chunk): boolean
  /** 굵게 보일 줄 (제목) */
  head?(line: string): boolean
  /** 저장본을 새로 읽고 내 초안과 함께 준다. 초안이 없어졌으면 null */
  read(): Promise<MergeRead | null>
  about?(): Promise<MergeAbout>
  check?(lines: string[], partAt: PartAt): MergeCheck
  /** hash가 그대로일 때만 저장한다. 그사이 바뀌었으면 false. 저장했으면 내 초안도 지운다 */
  save(lines: string[], partAt: PartAt, hash: string): Promise<boolean>
}

export interface Merging {
  hash: string; draft: string; sides: Sides
  sections: Section[]; names: string[]; chunks: Chunk[]
  /** 장 순서가 달라 한쪽에 맞춰 놓았다 */
  moved: boolean
  lines: string[]; marks: Mark[]
  /** 저장본이 바뀌어 다시 견준 것이다 */
  again: boolean
}

const PICKS: readonly Pick[] = ['none', 'base', 'now', 'mine', 'now+mine', 'mine+now', 'edited']
// 글의 꼴은 JSON 글로 쥔다 (칸이 깊어 like로 다 볼 수 없다). 저절로 하는 새로 고침은 다른 초안처럼 미룬다
const kept = keptDrafts('merge', like({ hash: '', draft: '', sides: '', text: '', marks: '' }), { words: (v) => v.text })

function start(r: MergeRead, rule: SplitRule | undefined, again: boolean): Merging {
  const { sections, moved } = sectionsOf(r.sides)
  const chunks = sections.flatMap((s, i) => chunksOf(s, i, rule))
  const nameOf = (s: Section) => (s.nowAt !== undefined ? r.sides.now[s.nowAt]!.name : [...r.sides.base, ...r.sides.mine].find((p) => p.lines === (s.base ?? s.mine))?.name ?? '')
  return { ...r, sections, names: sections.map(nameOf), chunks, moved, again, ...compose(chunks, []) }
}

/** 파일을 연다: 고르던 것이 있으면 잇고, 그사이 저장본이 바뀌었으면 고른 것을 지킨 채 다시 견준다 */
export async function openMerge(file: MergeFile): Promise<Merging | null> {
  const r = await file.read()
  if (!r) { kept.delete(file.key); return null }
  const was = restore(file, r.draft)
  if (!was) return start(r, file.rule, false)
  if (was.hash === r.hash) return was
  return start({ hash: r.hash, draft: r.draft, sides: rebase(was.chunks, was.marks, was.lines, was.sections, was.names, r.sides.now) }, file.rule, true)
}

/** 아직 고르지 않은 충돌 수 */
export const unsettled = (m: Merging): number => m.chunks.filter((c, i) => isOpen(c, m.marks[i]!.pick)).length

function restore(file: MergeFile, draft: string): Merging | null {
  const k = kept.get(file.key)
  if (!k || k.draft !== draft) return null
  const sides: Sides = JSON.parse(k.sides), m = start({ hash: k.hash, draft, sides }, file.rule, false)
  const marks: Mark[] = JSON.parse(k.marks)
  if (marks.length !== m.chunks.length || !marks.every((x) => PICKS.includes(x.pick))) return null
  return { ...m, lines: linesOf(k.text), marks }
}

export const keepMerge = (key: string, m: Merging, lines: string[], marks: Mark[]): void => {
  kept.set(key, { hash: m.hash, draft: m.draft, sides: JSON.stringify(m.sides), text: lines.join('\n'), marks: JSON.stringify(marks) })
}
export const forgetMerge = (key: string): void => { kept.delete(key) }

/** 결과의 줄이 속한 토막: 그 줄에서 시작했거나 앞에서 시작한 마지막 토막 */
export function chunkAt(marks: Mark[], line: number): number {
  let lo = 0, hi = marks.length - 1
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (marks[mid]!.at <= line) lo = mid; else hi = mid - 1 }
  return lo
}
export const partAtOf = (m: Merging, marks: Mark[]): PartAt => (line) => (marks.length ? m.sections[m.chunks[chunkAt(marks, line)]!.part]?.nowAt : undefined)

/** 지금 보는 변경을 옆 대화의 입력란에 붙일 글. 어느 쪽을 반영할지는 사용자가 이 창에서 고르므로, 에이전트에게는 파일을 고치지 말라고 적는다 */
export function mergeNote(file: { path: string; title: string }, m: Merging, i: number, no: number, all: number): Attach {
  const c = m.chunks[i]!, name = m.names[c.part]
  const side = (label: string, lines: string[]) => `${label}:\n${lines.length ? lines.join('\n').slice(0, 1100) : t('(없음)', '(nothing)')}`
  return { kind: 'selection', ref: file.path, label: [t(`변경 ${no}/${all}`, `Change ${no}/${all}`), name || file.title].join(' · ').slice(0, 200), text: [
    t(`「${file.title}」의 저장이 충돌해 두 글을 견주는 중입니다. 어느 쪽을 반영할지는 제가 고르니, 파일은 고치지 말고 설명만 해 주세요.`, `Saving "${file.title}" conflicted and I am comparing two versions. I choose which side to keep, so explain only and do not edit the file.`),
    side(t('처음 글', 'Original'), c.base), side(t('저장본', 'Saved version'), c.now), side(t('내 초안', 'My draft'), c.mine),
  ].join('\n\n') }
}

/** 장이 없는 글: 전체가 한 부분이다 */
export const wholeText = (text: string, was?: number): Part[] => [{ name: '', lines: linesOf(text), ...(was !== undefined && { was }) }]

/** 서버가 읽은 저장본의 때와 고친 이. 커밋한 그대로면 그 커밋의 것, 커밋 전이면 파일을 쓴 때만 */
export function savedBy({ mtime, git }: FileSaved): NonNullable<MergeAbout['saved']> {
  const c = git && !git.last.uncommitted ? git.last.commit : null
  return { at: Date.parse(c?.at ?? mtime), ...(c && { by: [...new Set(c.authors.map((a) => (a.agent ? a.name : t('나', 'Me'))))].join(', ') }), ...(git && { git }) }
}
