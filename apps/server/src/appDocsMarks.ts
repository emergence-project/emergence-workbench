/**
 * 완료의 확인에서 사용자가 누른 것과 확인 대화의 결과를 글과 PR에 어떻게 적는지 (명세 133 PR 2c). 고위험: 저절로 합치는 길의 한쪽이다.
 * 쓰는 길(PR · 합치기)은 appDocsWrite.ts이고, 여기서는 적을 글과 기록만 만든다.
 * - 「확인함」은 앱이 연 PR의 설명에 조건의 글의 해시와 함께 적어야 센다. 확인 대화의 「맞음」도 그렇다. 그래서 맡은 대화의 브랜치에 더하지 않고 늘 앱의 PR로 보낸다
 * - 조건은 번호와 해시로 고른다: 화면을 본 뒤 조건의 글이 바뀌었으면 적지 않는다
 */
import { changeJudgment, conditionIn, confirmAgain, confirmCondition, goneCondition, goneSum, heldKey, isHeld, judgedOnDay, JUDGE_SET, okKey, oneLineWords, REJECT_SET, reopenedPath, rejectCondition, reopenSpec, readSpecDoc, repickCondition, reviewSpec, specJudgments, withdrawn, type Pressed, type Reviewed, type SpecCondition, type Tried } from '@rw/core'
import type { AppDocWriteBody } from '@rw/core/contract/appDocs'
import type { z } from 'zod'
import type { DocNow } from './appDocs.js'
import { directStep, missing, quoted, type Did, type Job, type Note } from './appDocsJob.js'
import { t } from './i18n.js'
import type { Kept } from './specTalks.js'
import { WorkbenchError } from './workbench.js'

export type MarkBody = Extract<AppDocWriteBody, { op: 'confirm' | 'reject' | 'repick' | 'reopen' }>
export const isMark = (b: { op: string }): b is MarkBody => ['confirm', 'reject', 'repick', 'reopen'].includes(b.op)
export interface MarkStep { did: Did; line: string; permit: string; notes: z.infer<typeof Note>[]; pressed: Record<string, Pressed | null>; opened: string | null }

/** 아직 받지 못한 글에서 누른 것과 옮길 자리: 합쳐지기 전에도 화면의 수가 바로 맞게. 막힌 일은 완료를 막는 쪽만 얹는다: 누른 것과 「맞음」은 거둔 것으로(합쳐지지 않을 수 있는 확인으로 완료를 보이지 않게), 거둔 것과 「확인 못 함」의 기록은 그대로 얹고, 기록을 지운 것은 얹지 않는다 */
export function marksOn(jobs: readonly Job[], p: string): { pressed: Job['pressed']; opened: string | null } {
  const on = jobs.filter((j) => j.path === p && !j.landed && j.state !== 'changed' && j.from === null)
  return { pressed: Object.fromEntries(on.flatMap((j) => Object.entries(j.pressed).flatMap(([k, p]): [string, Pressed | null][] => (j.state !== 'blocked' ? [[k, p]] : isHeld(k) ? (p ? [[k, p]] : []) : [[k, null]])))), opened: on.flatMap((j) => j.opened ?? []).at(-1) ?? null }
}
/** 새 결과로 지울 「확인 못 함」의 기록: 결과를 낸 조건의 글과 해시가 같은 것만. 번호만 같고 글이 다른 기록은 남아 사용자가 확인한다 */
const freed = (list: readonly SpecCondition[], r: { id: string; sum: string }): string[] => list.find((c) => c.id === r.id && c.sum === r.sum)?.held ?? []
/**
 * 확인 대화의 결과를 적는 일: 어긋난 것이 있으면 맡은 대화에 알리고, 그 조건에 앞서 누른 「확인함」의 기록도 거둔다. cur = 결과를 적기 전의 글.
 * 맞음과 「확인 못 함」은 앱의 기록으로도 남긴다: 글의 줄은 에이전트가 고칠 수 있다. 새 결과는 그 조건의 앞의 기록을 지운다. 「확인 못 함」은 앞서 누른 것도 거둔다
 */
export function reviewStep(cur: DocNow, results: readonly Reviewed[], tries: readonly Tried[], day: string): MarkStep {
  const { path: p, text } = cur, list = cur.doc?.spec?.conditions.list ?? []
  const bad = results.filter((r) => !r.ok), unsure = tries.filter((x) => x.unsure), off = [...withdrawn(text, results), ...unsure.map((x) => x.id), ...[...bad, ...unsure].map((x) => okKey(x.id)), ...[...results, ...unsure].flatMap((x) => freed(list, x))]
  const said = [...results.map((r) => `${r.id} ${r.ok ? '맞음' : `어긋남 — ${quoted(r.text).slice(0, 200)}`}`), ...unsure.map((x) => `${x.id} 확인 못 함 — ${quoted(x.unsure!).slice(0, 200)}`)]
  return {
    did: 'review', pressed: { ...Object.fromEntries(off.map((k) => [k, null])), ...Object.fromEntries(results.filter((r) => r.ok).map((r) => [okKey(r.id), { sum: r.sum, date: day }])), ...Object.fromEntries(unsure.map((x) => [heldKey(x.id, x.sum), { sum: x.sum, date: day }])) }, opened: null, permit: `${day} 확인 대화의 결과만 앱이 적음`,
    line: `${day} ${said.length ? `확인한 결과: ${said.join(' · ')}` : `해 볼 방법의 초안을 적음: ${tries.map((x) => x.id).join(' · ')}`}`,
    notes: bad.length ? [{ open: false, text: `${t(`다른 에이전트가 명세를 확인해 어긋난 조건을 찾았습니다: ${p}`, `Another agent checked the spec and found conditions that do not hold: ${p}`)}\n${bad.map((r) => `- ${r.id}: ${r.text}`).join('\n')}\n${t('앱이 그 조건의 [x]를 지웠습니다. 고친 뒤 새 근거와 [x]를 적어 주세요.', 'The app cleared the [x] of those conditions. Fix them, then write new evidence and the [x].')}` }] : [],
  }
}

// ---------- 두 컴퓨터의 확인이 다를 때: 더 나쁜 쪽이 남는다 (12/27) ----------
/** 확인한 조건 하나의 결과. bad: 0 = 맞음, 1 = 확인 못 함, 2 = 어긋남 */
export interface Said { id: string; sum: string; evidence: string | null; bad: 0 | 1 | 2; text: string }
const saidOn = (c: SpecCondition): Said | null => {
  const m = /· (맞음|확인 못 함|어긋남)(?: · ([^·]+))? ·/.exec(c.review?.text ?? '')
  return m && { id: c.id, sum: c.sum, evidence: c.evidence, bad: m[1] === '맞음' ? 0 : m[1] === '어긋남' ? 2 : 1, text: m[1] === '맞음' ? '' : m[2]?.trim() ?? '' }
}
const listOf = (text: string) => readSpecDoc(text, { file: '.agents/specs/0-x.md' }).conditions.list
/** before → after로 적은 확인의 결과. after는 reviewSpec이 적은 글이라 이유에 「·」가 없다 (「,」로 바꿔 적는다) */
export const saidIn = (before: string, after: string): Said[] => {
  const was = new Map(listOf(before).map((c) => [c.id, c.review?.text]))
  return listOf(after).flatMap((c) => (c.review && c.review.text !== was.get(c.id) ? saidOn(c) ?? [] : []))
}
/** 다른 컴퓨터가 더 낫게 적은 같은 조건 · 같은 근거에 이 컴퓨터의 나쁜 결과를 적는 일. 그런 조건이 없으면 null */
export function overStep(cur: DocNow, ours: readonly Said[], day: string): { text: string; step: MarkStep } | null {
  const list = cur.doc?.spec?.conditions.list ?? []
  const pick = ours.filter((o) => list.some((c) => { const x = c.id === o.id && c.sum === o.sum && c.evidence === o.evidence && !c.review?.claimed ? saidOn(c) : null; return !!x && x.bad < o.bad }))
  const results = pick.filter((o) => o.bad === 2).map(({ id, sum, text }) => ({ id, sum, ok: false, text })), tries = pick.filter((o) => o.bad === 1).map(({ id, sum, text }) => ({ id, sum, text: '', unsure: text }))
  const text = pick.length ? reviewSpec(cur.text, results, tries, day) : null
  return text === null ? null : { text, step: reviewStep(cur, results, tries, day) }
}
/** 확인 대화의 결과를 적은 글. same = 확인할 때 본 글 그대로다. 그사이 달라졌으면 다른 컴퓨터가 더 낫게 적은 조건에만 적는다. 적을 것이 없으면 null */
export function reviewedStep(cur: DocNow, same: boolean, results: readonly Reviewed[], tries: readonly Tried[], ours: readonly Said[] = [], day: string): { text: string; step: MarkStep } | null {
  if (!same) return overStep(cur, ours, day)
  const text = reviewSpec(cur.text, results, tries, day)
  if (text === null) throw missing()
  return text === cur.text ? null : { text, step: reviewStep(cur, results, tries, day) }
}

const no = (ko: string, en: string) => new WorkbenchError(409, t(ko, en))
/** 그만두거나 다른 명세로 바뀐 것은 조건으로 끝난 것이 아니다 */
const DROPPED = ['바뀜', '그만둠']

const PRIVATE = () => t('원문은 개인 저장소에만 있습니다. 공개되는 글(명세 · PR · 커밋)에 옮기지 마세요.', 'The full words are only in the personal repository. Do not copy them into public text (spec, pull request, commit).')
/** 「다르게 정하기」: 공개 글과 PR에는 다르게 정했다는 것만 적고, 사용자의 말은 개인 저장소(keep)와 맡은 대화로 간다. 공개해도 되는 결과는 맡은 대화가 적으므로, 맡은 대화가 없으면 하나를 연다 (물음의 답과 같다) */
export function judgeStep(cur: DocNow, b: { id: string; words: string }, day: string) {
  const text = changeJudgment(cur.text, b.id, day), j = specJudgments(cur.text).find((x) => x.id === b.id), words = oneLineWords(b.words)
  if (text === null || !j) throw missing()
  const r = directStep(cur, text, 'save', day), keep: Kept[] = [{ id: j.id, words, text: j.text, n: judgedOnDay(j, day) + 1 }]
  return { text: r.text, keep, step: { ...r.step, line: `${day} 에이전트의 판단을 다르게 정함: ${j.id}`, permit: `${day} 사용자가 앱에서 누름`, notes: [{ open: true, text: [
    t(`사용자가 명세의 판단을 다르게 정했습니다: ${cur.path} ${j.id}`, `The user decided differently from a decision in the spec: ${cur.path} ${j.id}`),
    `${t('부딪힌 것', 'What conflicted')}: ${j.text}`, `${t('앞의 판단', 'Earlier decision')}: ${j.decided ?? t('적히지 않음', 'Not written')}`, `${t('사용자의 말', "The user's words")}: ${words}`, PRIVATE(),
    t(`앱이 여는 PR이 합쳐지면 명세의 ${j.id}에 「바꿈: ${day} · ${JUDGE_SET}」 줄이 있습니다. 그 바로 아래에 「  - 결과: 」로 시작하는 줄을 더해, 사용자가 정한 것을 공개해도 되는 한 문장으로 적어 주세요. 앱 밖의 에이전트는 이 줄을 읽고 일합니다. 「바꿈」 줄은 고치지 않습니다.`, `After the app's pull request is merged, ${j.id} of the spec has the line "바꿈: ${day} · ${JUDGE_SET}". Right below it, add a line that starts with "  - 결과: " and states what the user decided in one sentence that may be public. Agents outside the app work from that line. Do not change the "바꿈" line.`),
  ].join('\n') }] } }
}

/** 누른 것을 적은 글. 「아님」의 이유는 개인 저장소(keep)와 맡은 대화로만 간다 */
export function markStep(b: MarkBody, cur: DocNow, day: string): { text: string; /** 에이전트가 똑같은 줄을 적어 두어 글이 그대로일 때 대신 적을 글: 누른 기록이 남게 */ again?: string; keep?: Kept[]; step: MarkStep } {
  const spec = cur.doc?.spec
  if (!spec || spec.kind !== 'spec' || cur.source) throw no('확인하는 명세가 아닙니다', 'This is not a spec to check')
  const gone = () => no('그새 이 조건이 바뀌어 적지 않았습니다. 새로 읽은 글에서 다시 누르세요', 'The condition changed, so nothing was written. Press again on the new text')
  if (b.op === 'reopen') {
    if (spec.state !== '완료' || DROPPED.includes(spec.end?.word ?? '')) throw no('완료한 명세만 다시 열 수 있습니다', 'Only a finished spec can be opened again')
    const text = reopenSpec(cur.text, b.picks, day)
    if (text === null) throw gone()
    const to = reopenedPath(cur.path), ids = b.picks.map((p) => p.id)
    return { text, step: {
      did: 'reopen', line: `${day} 앱에서 완료한 명세를 다시 엶: ${ids.join(' · ')}`, permit: `${day} 사용자가 앱에서 「다시 열기」를 누름`, pressed: Object.fromEntries(ids.flatMap((id) => [[id, null], [okKey(id), null]])), opened: to === cur.path ? null : to,
      notes: [{ open: false, text: t(`사용자가 완료한 명세를 다시 열었습니다: ${to}\n모자란 조건: ${ids.join(' · ')}. 이 조건을 마저 만들고 새 근거를 적은 뒤 그 조건의 「아님:」 줄을 지우세요.`, `The user opened a finished spec again: ${to}\nConditions that fall short: ${ids.join(' · ')}. Finish them, write the new evidence, then remove the "아님:" line of the condition.`) }],
    } }
  }
  if (spec.archived) throw no('완료해 옮긴 명세입니다. 「다시 열기」를 누르세요', 'This spec is finished and archived. Press "Open again"')
  const own = spec.conditions.list.find((x) => x.id === b.id), c = conditionIn(cur.text, b), step = { did: b.op, permit: `${day} 사용자가 앱에서 누름`, notes: [], opened: null }
  if (own?.gone && own.sum === b.sum) {
    if (b.op !== 'confirm' || own.confirmed) throw no('글에서 없어진 조건은 「확인함」만 누를 수 있습니다. 없애면 안 되는 조건이면 맡은 대화에 다시 적어 달라고 말해 주세요', 'Only "Checked" works for a condition that is gone from the text. If it must stay, ask the conversation to write it again')
    return { text: goneCondition(cur.text, own.id, day), step: { ...step, line: `${day} 앱에서 「확인함」 단추를 누름: ${own.id} 글에서 없어진 조건`, pressed: { [own.id]: { sum: goneSum(own.sum), date: day } } } }
  }
  if (!c) throw gone()
  const what = `${c.id} ${quoted(c.text).slice(0, 200)}`
  if (b.op === 'repick') {
    const text = own?.user ? repickCondition(cur.text, b) : null
    if (text === null) throw no('고른 것이 없습니다', 'Nothing was chosen')
    return { text, step: { ...step, line: `${day} 앱에서 확인을 다시 고름: ${what}`, pressed: { [c.id]: null }, notes: c.rejected ? [{ open: false, text: t(`사용자가 「아님」을 거두고 다시 고릅니다: ${cur.path} ${c.id}`, `The user took back "Not right" and will choose again: ${cur.path} ${c.id}`) }] : [] } }
  }
  if (!spec.checks.some((x) => x.id === c.id)) throw no('지금 확인할 조건이 아닙니다. 이미 고른 것은 「다시 고르기」로 바꿉니다', 'This condition is not waiting for your check. Change an earlier choice with "Choose again"')
  if (b.op === 'confirm') {
    const on = confirmCondition(cur.text, b, day)!
    return { text: on, ...(on === cur.text && { again: confirmAgain(cur.text, b, day)! }), step: { ...step, line: `${day} 앱에서 「확인함」 단추를 누름: ${what}`, pressed: { [c.id]: { sum: c.sum, date: day } } } }
  }
  const words = oneLineWords(b.words)
  return { text: rejectCondition(cur.text, b, day, REJECT_SET)!, keep: [{ id: c.id, words, text: c.text }], step: {
    ...step, line: `${day} 앱에서 「아님」 단추를 누름: ${what}`, pressed: { [c.id]: null, [okKey(c.id)]: null },
    notes: [{ open: true, text: `${t('사용자가 만든 것을 써 보고 「아님」이라고 답했습니다.', 'The user tried what was built and answered "Not right".')}\n${t('명세', 'Spec')}: ${cur.path}\n${t('조건', 'Condition')}: ${c.id}. ${c.text}\n${t('다른 것', 'What is different')}: ${words}\n${PRIVATE()}\n${t('앱이 그 조건에 「아님:」 줄을 적었습니다. 고친 뒤 그 줄을 지우고 근거를 새로 적으면 다시 사용자가 확인할 것이 됩니다. 「확인함:」과 「확인:」은 적지 마세요: 사용자가 앱에서 누른 것과 앱이 연 확인의 결과만 셉니다.', 'The app wrote an "아님:" line under that condition. Fix it, then remove that line and write new evidence, and the user is asked to check again. Do not write "확인함:" or "확인:": only what the user presses in the app and the results of the checks the app opens count.')}` }],
  } }
}
