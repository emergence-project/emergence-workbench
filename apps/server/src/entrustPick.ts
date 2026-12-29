/**
 * 맡긴 명세에서 다음 조각을 고른다 (명세 137 PR 2). 모델이 아니라 앱이 고르고, 조각을 지어내지 않는다.
 * - 조각과 차례는 「진행」의 줄(core spec-progress.mjs)이다: 명세에 적힌 PR 가운데 합친 것도 열린 것도 없는 첫 조각. 합친 것은 PR의 `명세:` 줄로 센다.
 * - 한 명세의 조각은 앞의 것이 합쳐진 뒤에 다음을 연다. 막히면 그 명세의 뒤 조각이 아니라 다음 명세로 간다: 어느 조각이 앞 조각에 기대는지는 명세에 적혀 있지 않다.
 * - 조각이 모두 합쳐진 명세는 완료 조건의 확인을 기다리고, 못 미친 것이 있으면 고치는 조각을 고른다 (entrustDone.ts).
 * - 글로 알 수 없으면(건드릴 영역이 비어 있음) 겹친다고 본다.
 * 순수 함수다: 읽고 여는 것은 entrust.ts가 한다
 */
import { goalId, progressNow, type SpecOverlaps } from '@rw/core'
import type { SpecDoc } from '@rw/core'
import type { AppDoc, AppDocWrite } from '@rw/core/contract/appDocs'
import type { EntrustRow } from '@rw/core/contract/entrust'
import type { Done } from './entrustDone.js'
import { relinked, type Fills } from './entrustGoal.js'
import { t } from './i18n.js'

export const unitKey = (spec: string, unit: string): string => `${spec}\n${unit}`
/** 이번에 남긴 조각. merge = 사용자가 합치면 이어 간다 */
type Kept = 'left' | 'merge'
export interface PickInput {
  docs: readonly AppDoc[]
  /** 이번에 이미 한 조각 (unitKey): 다시 고르지 않는다 */
  past: ReadonlyMap<string, 'merged' | Kept>
  /** 하고 있는 일과 부딪히는 파일 (core specOverlaps) */
  overlaps: (spec: SpecDoc) => SpecOverlaps
  /** 이번에 남긴 PR: 사용자가 볼 때까지 열려 있다 */
  leftPrs?: ReadonlyMap<number, Kept>
  /** 명세마다 시작할 때 적혀 있던 조각 (unitKey(조각, 이름)). 있으면 거기 없는 조각은 고르지 않는다: 조각 목록은 승인한 칸 밖에 있어 에이전트가 더할 수 있다 */
  known?: ReadonlyMap<string, ReadonlySet<string>>
  /** 시작할 때 채운다고 적은 목표와 조건 */
  fills?: Fills
  /** 앱에서 고치고 승인한 일들: 승인이 main에 합쳐지기를 기다린다 */
  writes?: readonly Pick<AppDocWrite, 'did' | 'files' | 'state'>[]
  /** 조각이 모두 합쳐진 명세의 확인 (entrustDone.ts). 도는 동안만 있다 */
  done?: (doc: AppDoc) => Done
}

type Units = NonNullable<AppDoc['course']>['units']
const PR = (id: string) => `PR ${id}`

/** 답하지 않은 물음 가운데 이 조각에 걸린 것: 이 조각을 말했거나, 이 명세의 어느 조각도 말하지 않은 것 */
function askOn(doc: AppDoc, units: Units, i: number): string | undefined {
  const rows = units.map((r, n) => ({ ...r, pr: -1 - n, state: 'open' as const }))
  const asks = [...doc.spec!.questions, ...doc.course!.branches.flatMap((b) => b.questions)].filter((q) => !q.answer)
  return asks.find((q) => {
    const hit = progressNow(rows, { waiting: new Set(), asks: [{ text: q.text, pr: null }] })
    return hit[i]!.state === 'turn' || hit.every((r) => r.state !== 'turn')
  })?.text
}

/** 두 목록이 함께 가리키는 파일 (폴더는 /로 끝난다) */
function shared(a: readonly string[], b: readonly string[]): string[] {
  const under = (x: string, y: string) => x === y || (y.endsWith('/') && x.startsWith(y))
  return [...new Set([...a.filter((x) => b.some((y) => under(x, y))), ...b.filter((y) => a.some((x) => under(y, x)))])]
}

type Look = Pick<EntrustRow, 'state' | 'next' | 'why' | 'turn'>
const no = (state: 'wait' | 'stop' | 'done', why: string | null = null, turn?: EntrustRow['turn']): Look => ({ state, next: null, why, ...(turn && { turn }) })

const goalOf = (doc: AppDoc, docs: readonly AppDoc[]) => docs.find((d) => d.spec?.kind === 'goal' && goalId(d.path) === doc.spec!.goal)?.spec
/** 조건을 채운다고 적은 목표가 지금 승인한 그대로가 아닌 이유 (명세 143 C3): 무엇을 이루려는지가 달라져, 그 조건을 채우는 명세만 멈춘다. 승인을 취소했거나, 끝냈거나, 글이 없어도 같다 */
function goalOff(doc: AppDoc, docs: readonly AppDoc[]): string | undefined {
  if (!doc.spec!.meets.length) return undefined
  const up = goalOf(doc, docs)
  if (!up) return t('조건을 채운다고 적은 목표를 찾지 못했습니다', 'The goal whose conditions it fills was not found')
  if (up.archived) return t('목표가 끝났습니다', 'Its goal has ended')
  if (!up.approved) return t('목표가 승인되어 있지 않습니다', 'Its goal is not approved')
  return up.changedSections.length ? t('목표가 승인한 뒤 바뀌어 다시 승인을 기다립니다', 'Its goal changed after approval and waits for approval again') : undefined
}
/** 이 명세의 일을 하면 안 되는 이유: 없음 · 승인하지 않음 · 승인한 뒤 바뀜 · 목표가 승인한 그대로가 아님. docs = 목표를 찾을 앱 문서 */
export function unfit(doc: AppDoc | undefined, docs: readonly AppDoc[], fills?: Fills): string | undefined {
  const spec = doc?.spec
  if (!spec) return t('명세를 찾지 못했습니다', 'The spec was not found')
  if (!spec.approved || spec.kind !== 'spec' || spec.design) return t('승인하지 않은 명세입니다', 'This spec is not approved')
  if (spec.changedSections.length) return t('승인한 뒤 바뀌어 다시 승인을 기다립니다', 'It changed after approval and waits for approval again')
  if (relinked(doc, fills)) return t('시작한 뒤에 채우는 목표나 조건이 바뀌었습니다. 다시 시작하면 맡깁니다', 'The goal or conditions it fills changed after the start. Start again to include it')
  return goalOff(doc, docs)
}

/** 다른 명세를 보지 않고 이 명세만으로 */
function alone(doc: AppDoc, o: PickInput): Look {
  const spec = doc.spec!, units = doc.course?.units ?? []
  if (spec.archived || spec.state === '완료' || spec.state === '확인 기다림') return no('done')
  const bad = unfit(doc, o.docs, o.fills)
  // 사용자가 명세나 목표를 다시 승인하면 이어 간다. 목표가 끝났거나 없거나, 채우는 조건이 바뀌었으면 승인할 것이 없어 기다리지 않는다
  if (bad) return no('stop', bad, spec.approved && spec.kind === 'spec' && !spec.design && (spec.changedSections.length > 0 || (!relinked(doc, o.fills) && goalOf(doc, o.docs)?.archived === false)) ? 'answer' : undefined)
  // 앱에서 누른 승인이 아직 main에 없다: 지금 열면 새 대화가 승인 전의 글을 읽는다
  // 목표의 승인도 같다: 그 승인이 합쳐지지 못하면 조각만 먼저 열린다
  if (o.writes?.some((w) => w.did.includes('approve') && w.files.some((p) => p === doc.path || (spec.meets.length > 0 && goalId(p) === spec.goal)) && w.state !== 'merged' && w.state !== 'changed')) return no('wait', t('승인한 글을 main에 합치는 중입니다', 'The approval is being merged into main'))
  if (!units.some((r) => r.units.length)) return no('stop', t('명세에 조각이 적혀 있지 않습니다 (「- PR 1: 이름」)', 'The spec lists no parts ("- PR 1: name")'))
  const kept = (r: Units[number]) => { const all = [...r.units.map((x) => o.past.get(unitKey(doc.path, PR(x)))), r.pr === null ? undefined : o.leftPrs?.get(r.pr)]; return all.find((x) => x === 'left') ?? all.find((x) => x === 'merge') }
  // 그 뒤에 사용자가 합쳤으면 남긴 것이 아니다
  const left = units.find((r) => r.state !== 'merged' && kept(r))
  // PR을 합치지 않고 닫았으면 기다리지 않는다
  // 이름이 없는 것은 확인에서 못 미친 조건을 고치는 PR이다
  const name = left && (left.units.map(PR).join(' · ') || t('못 미친 조건을 고치는 조각', 'The part that fixes the conditions'))
  if (left && kept(left) === 'merge' && left.state === 'open') return no('stop', t(`${name}의 PR #${left.pr}을 직접 합치기를 기다립니다`, `${name} waits for you to merge pull request #${left.pr}`), 'merge')
  if (left) return no('stop', t(`${name}을 남겼습니다`, `${name} was left`))
  const open = units.find((r) => r.state === 'open')
  if (open) return no('wait', t(`앞 조각의 PR #${open.pr}이 합쳐지기를 기다립니다`, `Waits until pull request #${open.pr} is merged`), 'merge')
  const i = units.findIndex((r) => r.state === 'wait')
  if (i < 0) {
    const d = o.done?.(doc)
    if (!d || d.state === 'ok') return no('done')
    return d.state === 'fix' ? { state: 'ready', next: { spec: doc.path, unit: d.unit, name: d.short.map((c) => c.id).join(' · ') }, why: null } : no(d.state === 'wait' ? 'wait' : 'done', d.why)
  }
  const row = units[i]!, unit = PR(row.units[0]!)
  if (o.past.has(unitKey(doc.path, unit))) return no('wait', t('합친 것을 main에서 받는 중입니다', 'The merged part is being fetched from main'))
  if (o.known && !o.known.get(doc.path)?.has(unitKey(unit, row.name ?? ''))) return no('stop', t(`시작한 뒤에 더해지거나 이름이 바뀐 조각입니다: ${unit}. 다시 시작하면 맡깁니다`, `This part was added or renamed after the start: ${unit}. Start again to include it`))
  const ask = askOn(doc, units, i)
  if (ask) return no('stop', t(`답이 없는 「정할 것」이 있습니다: ${ask}`, `An open question waits for you: ${ask}`), 'answer')
  return { state: 'ready', next: { spec: doc.path, unit, name: row.name }, why: null }
}

/** 고른 명세마다 한 줄, 고른 차례대로. 처음으로 ready인 줄이 다음에 맡길 것이다 */
export function entrustRows(queue: readonly string[], o: PickInput): EntrustRow[] {
  const all = queue.map((path) => { const doc = o.docs.find((d) => d.path === path); return { path, doc: doc?.spec ? doc : undefined } })
  const out: EntrustRow[] = []
  for (const { path, doc } of all) {
    if (!doc) { out.push({ path, title: path, ...no('stop', unfit(undefined, o.docs)), left: 0, open: [], risk: [], loose: [], overlaps: [] }); continue }
    const spec = doc.spec!, units = doc.course?.units ?? []
    const overlaps = all.flatMap((x) => { const files = x.doc && x.doc !== doc ? shared(spec.paths, x.doc.spec!.paths) : []; return files.length ? [{ path: x.path, title: x.doc!.title.ko, files }] : [] })
    let look = alone(doc, o)
    if (look.state === 'ready') {
      const before = out.filter((r) => r.state !== 'done')
      const hit = before.find((r) => overlaps.some((x) => x.path === r.path))
      const blind = hit ? undefined : before.find((r) => !spec.paths.length || !all.find((x) => x.path === r.path)?.doc?.spec?.paths.length)
      const work = o.overlaps(spec).rows[0], mine = work && [...(o.leftPrs ?? [])].find(([n]) => work.name.ko.startsWith(`PR #${n} `))?.[1]
      if (hit) look = no(hit.state === 'stop' ? 'stop' : 'wait', t(`앞의 「${hit.title}」와 같은 파일을 고칩니다: ${overlaps.find((x) => x.path === hit.path)!.files.join(', ')}`, `It changes the same files as "${hit.title}" before it: ${overlaps.find((x) => x.path === hit.path)!.files.join(', ')}`), hit.turn)
      else if (blind) look = no(blind.state === 'stop' ? 'stop' : 'wait', t(`「건드릴 영역」에 파일이 적혀 있지 않아 앞의 「${blind.title}」와 겹치는지 모릅니다`, `The files to change are not listed, so an overlap with "${blind.title}" before it is unknown`), blind.turn)
      else if (work) look = no(mine ? 'stop' : 'wait', t(`하고 있는 일과 파일이 겹칩니다: ${work.name.ko} (${work.files.slice(0, 3).join(', ')})`, `Its files overlap with work in progress: ${work.name.en} (${work.files.slice(0, 3).join(', ')})`), mine === 'merge' ? 'merge' : undefined)
    }
    const open = look.state === 'stop' && !look.turn ? [] : units.flatMap((r) => (r.state === 'wait' && r.units.length ? [{ unit: PR(r.units[0]!), name: r.name }] : [])).filter((u) => !o.past.has(unitKey(path, u.unit)) && (!o.known || o.known.get(path)?.has(unitKey(u.unit, u.name ?? ''))))
    out.push({ path, title: doc.title.ko, ...look, open, left: units.filter((r) => r.state === 'wait').length, risk: doc.risk, loose: units.flatMap((r) => (!r.units.length && r.pr !== null ? [r.pr] : [])), overlaps })
  }
  return out
}
