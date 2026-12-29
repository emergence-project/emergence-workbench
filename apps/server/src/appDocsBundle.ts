/**
 * 목표와 그 명세들을 묶어 한 번에 승인하는 화면이 보일 것 (명세 143 PR 2): 조건마다 채우는 명세, 할 명세, 하지 않을 것, 지금 승인할 수 없는 까닭, 다른 에이전트가 본 것.
 * 화면은 이 답 하나로 그리고 그 key로 승인한다: 본 것과 승인하는 것이 어긋나지 않게. 승인을 적는 것은 appDocsApproval.ts(bundleStep)와 appDocsWrite.ts다.
 * main에 있는 글만 묶는다. 초안은 대화마다 브랜치가 달라 한 번에 승인할 수 없다
 */
import { changedAfterApproval, GOAL_CONDITIONS, GOAL_WHY, goalConditions, goalId, goalParts, specFrontMatter, specSection, writtenUnits, type SpecDoc } from '@rw/core'
import type { AppDoc, AppDocBundle, AppDocCheck } from '@rw/core/contract/appDocs'
import type { AppDocsReader, DocNow } from './appDocs.js'
import { bundleKey, settled } from './appDocsApproval.js'
import { t } from './i18n.js'

export interface Bundle { goal: DocNow; /** 아직 끝나지 않은 명세: 승인하고 할 것 */ specs: DocNow[]; key: string; view: Omit<AppDocBundle, 'seen'> }

const over = (s: SpecDoc) => s.archived || s.state === '완료' || s.state === '확인 기다림'
/** 맡길 조각이 남았나: 조각을 모두 합치고 확인만 남은 명세는 맡긴 명세가 받지 않는다 (entrust.ts set) */
const left = (d: AppDoc) => !d.course?.units.some((u) => u.units.length) || d.course.units.some((u) => u.state !== 'merged')
/** 목록의 줄들. 이어 적은 줄은 앞 줄에 붙인다 */
function items(section: string | null): string[] {
  const out: string[] = []
  for (const l of (section ?? '').split('\n')) {
    const item = /^[-*][ \t]+(.+)$/.exec(l)
    if (item) out.push(item[1]!.trim())
    else if (l.trim()) { if (out.length) out[out.length - 1] += ` ${l.trim()}`; else out.push(l.trim()) }
  }
  return out
}
/** 명세를 지금 묶을 수 없는 까닭 */
function stopOf(d: AppDoc, units: number): string | undefined {
  const s = d.spec!, name = d.title.ko
  if (s.state !== '승인 기다림' && (!s.approved || s.changedSections.length)) return t(`「${name}」는 아직 승인을 청하지 않았습니다`, `"${name}" does not ask for approval yet`)
  if ([...s.questions, ...(d.course?.branches.flatMap((b) => b.questions) ?? [])].some((q) => !q.answer)) return t(`「${name}」에 답하지 않은 물음이 있습니다`, `"${name}" has a question without an answer`)
  return units ? undefined : t(`「${name}」에 조각이 적혀 있지 않습니다 (「- PR 1: 이름」)`, `"${name}" lists no parts ("- PR 1: name")`)
}

/** 묶을 것과 화면에 보일 것. 조건을 적은 지금의 목표가 아니면 null */
export async function bundleOf(docs: Pick<AppDocsReader, 'list' | 'now'>, path: string): Promise<Bundle | null> {
  const goal = await docs.now(path), own = goal?.doc?.spec
  if (!goal || own?.kind !== 'goal' || own.archived) return null
  const { body } = specFrontMatter(goal.text), { parts } = goalParts(body), { list, rest } = goalConditions(parts[GOAL_CONDITIONS])
  if (!list.length) return null
  const ids = list.map((c) => c.id), mine = (await docs.list()).docs.filter((d) => d.spec?.kind === 'spec' && !d.spec.design && d.spec.goal === goalId(path) && d.spec.meets.some((m) => ids.includes(m)))
  const todo = mine.filter((d) => !over(d.spec!)), specs = (await Promise.all(todo.map((d) => docs.now(d.path)))).filter((x) => x !== null)
  const units = new Map(specs.map((s) => [s.path, writtenUnits(s.text).length])), empty = ids.filter((id) => !mine.some((d) => d.spec!.meets.includes(id))), twice = ids.filter((id, i) => ids.indexOf(id) !== i)
  const why = [
    own.gaps.length > 0 && t(`목표의 빈 칸: ${own.gaps.join(' · ')}`, `Empty parts of the goal: ${own.gaps.join(' · ')}`),
    !own.gaps.length && own.state !== '승인 기다림' && own.state !== '승인함' && t('목표가 아직 승인을 청하지 않았습니다', 'The goal does not ask for approval yet'),
    rest && t('조건으로 읽지 못한 줄이 있습니다 (「- G1. 조건」)', 'Some lines could not be read as conditions ("- G1. condition")'),
    twice.length > 0 && t(`번호가 겹친 조건: ${twice.join(' · ')}`, `Conditions with the same number: ${twice.join(' · ')}`),
    empty.length > 0 && t(`채우는 명세가 없는 조건: ${empty.join(' · ')}`, `Conditions with no spec: ${empty.join(' · ')}`),
    !empty.length && !todo.some(left) && t('남은 조각이 없습니다', 'No parts are left'),
    // 다른 에이전트는 main의 글을 읽는다: 아직 합치지 않은 고침이 있으면 다른 글을 보게 된다
    ...[goal, ...specs].map((x) => changedAfterApproval(x.raw, x.text).length > 0 && t(`고친 글을 합치는 중입니다: ${x.path}`, `An edit is being merged: ${x.path}`)),
    ...todo.map((d) => stopOf(d, units.get(d.path) ?? 0)),
  ].filter((x): x is string => !!x)
  const key = bundleKey(goal, specs)
  return { goal, specs, key, view: {
    path, key, why, approved: settled(goal, own) && todo.every((d) => d.spec!.approved && !d.spec!.changedSections.length),
    reasons: GOAL_WHY.map((name) => ({ name, text: parts[name] ?? '' })),
    conditions: list.map((c) => ({ ...c, by: mine.filter((d) => d.spec!.meets.includes(c.id)).map((d) => ({ path: d.path, title: d.title.ko })) })),
    specs: todo.map((d) => ({ path: d.path, title: d.title.ko, units: units.get(d.path) ?? 0, left: left(d), area: d.spec!.area, files: d.spec!.paths.length, risk: d.risk })),
    not: [goal, ...specs].flatMap((x) => items(specSection(specFrontMatter(x.text).body, '하지 않을 것')).map((text) => ({ text, from: x.path }))),
  } }
}

// ---------- 다른 에이전트가 보는 것 ----------
export const bundlePrompt = (b: Bundle, ended: readonly string[], rules: (last: string) => string) => `The user is about to approve a goal and its specs together, once. After that, agents build all of it without asking. You did not write these documents. Check them before the user decides (text at commit ${b.goal.commit}).
Goal: ${b.goal.path}
Specs:
${b.specs.map((s) => `- ${s.path}`).join('\n')}
Ended goals:
${ended.map((p) => `- ${p}`).join('\n') || '- none'}
Read all of them, the ended goals included. Answer three questions:
1. MISSING: does a condition under 「${GOAL_CONDITIONS}」 stay unmet even when every spec that names it in \`meets\` is finished? Is something needed to reach the goal that no condition states?
2. CONFLICT: do two specs contradict each other, or does a spec do what the goal or another spec excludes under 「하지 않을 것」?
3. SIMILAR: does the goal or a spec take a direction that an ended goal stopped, or that a goal lists under 「고르지 않은 방향」? Say why it was stopped then, and whether these specs avoid that reason.
${rules(' after the result lines')}
End with result lines, one finding per line, in short plain sentences. Write each of the three at least once, and write 없음 when there is none:
MISSING: 없음 | <condition id and what is missing>
CONFLICT: 없음 | <the two specs and what contradicts>
SIMILAR: 없음 | <path of the ended goal> — <why it was stopped then, and how this differs>`

type Found = Pick<AppDocBundle['seen'], 'missing' | 'conflict' | 'similar'>
/** 답의 결과 줄. 셋 가운데 하나라도 없거나 비면 null: 보지 않은 것을 없음으로 보이지 않는다. 결과 줄 아래에 이어 적은 줄도 찾은 것이다 */
export function readSeen(answer: string): Found | null {
  const out: Record<string, string[]> = {}
  let at: string[] | undefined
  for (const l of answer.split('\n')) {
    if (/^[ \t*`]*END OF ANSWER/.test(l)) break
    const m = /^[ \t*`>-]*(MISSING|CONFLICT|SIMILAR):(.*)$/.exec(l), text = (m ? m[2]! : l).replace(/^[ \t*>-]+|[ \t*]+$/g, '')
    if (m) at = out[m[1]!.toLowerCase()] ??= []
    if (/[\p{L}\p{N}]/u.test(text)) at?.push(text)
  }
  if (!out['missing']?.length || !out['conflict']?.length || !out['similar']?.length) return null
  const real = (xs: string[]) => xs.filter((x) => !/^`?(?:없음|none)\.?`?$/i.test(x))
  return { missing: real(out['missing']), conflict: real(out['conflict']), similar: real(out['similar']).map((x) => {
    const m = /^`?(\.agents\/goals\/[^\s`]+\.md)`?[ \t]*(?:—|–|-|:)[ \t]*(.+)$/.exec(x)
    return m ? { path: m[1]!, text: m[2]! } : { path: null, text: x }
  }) }
}
/** 지금 글을 본 결과. rows = 확인 대화들 (appDocsCheck.ts) */
export function seenOf(rows: readonly AppDocCheck[], path: string, key: string): AppDocBundle['seen'] {
  const r = rows.filter((x) => x.kind === 'bundle' && x.path === path && x.hash === key).at(-1), found = r?.state === 'done' ? readSeen(r.impact ?? '') : null
  const base = { chat: r?.chat ?? null, error: r?.error ?? null, missing: [], conflict: [], similar: [], ...found }
  return { state: !r ? 'none' : r.state === 'done' && !found ? 'failed' : r.state, ...base }
}
