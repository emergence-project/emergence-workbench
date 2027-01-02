/** 명세 · 목표가 아직 승인한 그대로인가 (명세 133 PR 5). 앱을 끈 때도 같은 상태가 나오게 approvedText.mjs 하나를 `pnpm agent:dev-status`와 함께 쓴다 */
import { approvalCommit, approvalLine, approvalWords, approveDoc, approvableAgain, changedAfterApproval, writtenUnits, type SpecDoc } from '@rw/core'
import type { DocNow } from './appDocs.js'
import { approvedAsIs, approvedText, approveTell, specOf, type Did, type Job } from './appDocsJob.js'
import { sectionsSum, sha256 } from './approvedText.mjs'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

export { approvedLine, approvedTexts, COMPARED_FROM, DOC_PR, pressedApproval, savedLine, sectionsSum, seenTexts, sha256 } from './approvedText.mjs'

/** 「승인」을 눌러 적을 글과 그 일에 적을 것. anew = 이미 승인했어도 다시 적는다 (묶어서 승인하는 목표) */
export function approveStep(cur: DocNow, spec: SpecDoc, day: string, anew = false) {
  // 대화에서 말로 승인한 명세는 앱에서 한 번 더 승인할 수 있다: 카드 없이 합칠 때 앱은 여기서 누른 것만 센다 (specMerge.ts)
  const again = spec.state !== '승인 기다림' && !cur.source && (anew || approvableAgain(spec, cur.text))
  if (spec.state !== '승인 기다림' && !again) throw new WorkbenchError(409, t('승인을 기다리는 글이 아닙니다', 'This doc is not waiting for approval'))
  if (!cur.commit) throw new WorkbenchError(409, t('아직 커밋하지 않은 초안입니다. 에이전트가 커밋한 뒤 다시 누르세요', 'This draft is not committed yet. Press again after the agent commits it'))
  // 승인 줄에는 승인한 글의 커밋을 적는다: 아직 합치지 않은 고침이 다섯 칸에 있으면 그 글의 커밋이 없다
  if (changedAfterApproval(cur.raw, cur.text).length) throw new WorkbenchError(409, t('고친 글을 합친 뒤에 승인할 수 있습니다', 'You can approve it after the edit is merged'))
  return { text: approveDoc(cur.text, approvalWords(day, cur.commit, sectionsSum(cur.text), again ? spec.approvedOn : null)), step: {
    tell: approveTell(cur.commit), did: 'approve' as const, line: `${day} 앱에서 「승인」 단추를 누름`, permit: `${day} 사용자가 앱에서 「승인」 단추를 누름`,
    notes: [{ open: false, merged: true, text: approvedText(cur.path) }],
    // 다시 하는 승인은 앱의 기록을 남기려는 것이다: 맡은 대화에 전하지 않고 앱의 PR로 바로 적는다
    ...(again && { pressed: {} }),
  } }
}
/** 묶어서 승인하는 글들의 해시 (명세 143): 목표와 명세마다의 승인할 칸과, 화면이 보이는 머리말(어느 조건을 채우나 · 영역), PR마다의 이름과 할 일. 뒤에 적는 [x] · 근거 · 승인 줄 · 그 PR의 번호는 들지 않는다 */
export const bundleKey =(goal: DocNow, specs: readonly DocNow[]): string => sha256(JSON.stringify([goal, ...specs].map((x) => { const s = specOf(x); return [x.path, sectionsSum(x.text), s?.goal, s?.meets, s?.area, writtenUnits(x.text, true).map((u) => [u.id, ...[u.name, u.plan].map(noOwnPr)])] })))
/** 단위 줄의 그 PR 번호 자리(「- PR 1(이름): #9. 할 일」)만 뺀다. 할 일의 글이 가리키는 번호(「#12를 고친다」)는 승인한 글이다 */
const noOwnPr = (v: string | null): string => (v ?? '').replace(/^#\d+(?:\.\s+|\.?$)/, '')
/** 묶을 때 다시 승인하지 않아도 되나. 목표는 앱에서 승인해 커밋이 적힌 것만이다: 앱이 견주지 않는 옛 승인(대화의 말)을 그대로 두면, 뒤에 조건이 바뀌어도 멈추지 않는다 */
export const settled = (cur: DocNow, spec: SpecDoc): boolean => spec.approved && !spec.changedSections.length && (spec.kind !== 'goal' || !!approvalCommit(cur.text))
/** 묶어서 승인하는 화면을 연 뒤 글이 바뀌었다 */
export const bundleMoved = () => new WorkbenchError(409, t('화면을 연 뒤 글이 바뀌어 승인하지 않았습니다. 바뀐 화면을 읽고 다시 누르세요', 'A doc changed after you opened this screen, so nothing was approved. Read the new screen and press again'))
/** 묶은 글마다의 승인. 이미 승인한 그대로인 글은 빼고, 하나라도 승인할 수 없으면 던진다: 묶음의 일부만 승인하지 않는다. 승인할 것이 없으면 null */
export function bundleStep(goal: DocNow, specs: readonly DocNow[], day: string) {
  const all = [goal, ...specs].flatMap((cur) => {
    const spec = specOf(cur)
    if (!spec) throw new WorkbenchError(400, t('승인하는 글이 아닙니다', 'This doc is not one to approve'))
    return settled(cur, spec) ? [] : [{ cur, after: approveStep(cur, spec, day, spec.kind === 'goal' && spec.state === '승인함') }]
  }), [first, ...rest] = all
  if (!first) return null
  return { cur: first.cur, text: first.after.text, step: {
    did: 'approve' as const, line: `${day} 앱에서 목표와 명세를 묶어 「승인」 단추를 누름 (글 ${all.length}개)`, permit: `${day} 사용자가 앱에서 목표와 명세를 묶어 「승인」 단추를 누름`,
    // 맡은 대화에 전하지 않고 앱의 PR로 바로 적는다
    pressed: {}, approves: all.map((x) => x.cur.path),
    also: rest.map((x) => ({ path: x.cur.path, before: x.cur.text, after: x.after.text, locked: x.cur.locked })),
  } }
}
/** 승인한 칸의 해시를 일에 적는다: 「승인」을 누른 글(main = 그 일의 글)이거나, 그 뒤에 사용자가 고쳐 저장한 글(own). 취소하면 지운다 */
export function approvedOn(j: Job, f: { path: string; after: string }, did: Did, main: boolean, own: boolean): void {
  if (did === 'cancel') delete j.approved[f.path]
  else if ((did === 'approve' && main) || (own && j.approved[f.path])) j.approved[f.path] = sectionsSum(f.after)
}
/**
 * 대화의 초안에 한 승인(Store.told)은 그 대화의 PR로 들어와 앱의 기록이 없다. main의 다섯 칸이 누른 때 적어 둔 해시(sum)와 같고 승인한 글이면, 앱의 PR로 기록을 남긴다.
 * 승인 줄의 커밋도 합치며 사라진 초안의 것에서 main의 것으로 바꾼다. 아직 아니면 null
 */
function toldStep(cur: DocNow, sum: string, day: string) {
  const line = approvalLine(cur.text), old = approvalCommit(cur.text)
  if (!old || cur.commit.startsWith(old) || cur.raw !== cur.text || !approvedAsIs(specOf(cur)) || sectionsSum(cur.text) !== sum) return null
  const said = `${day} 대화의 초안에서 누른 「승인」을 기록함`
  return { text: cur.text.replace(line, () => line.replace(old, cur.commit.slice(0, 12))), step: { did: 'approve' as const, line: said, permit: said, pressed: {} } }
}
/** 초안에 한 승인을 하나씩 기록한다. 하나가 안 되면 남겨 두고 다음 것을 한다 */
export async function recordTold(told: Record<string, string>, now: (p: string) => Promise<DocNow | null>, put: (cur: DocNow, next: string, step: NonNullable<ReturnType<typeof toldStep>>['step']) => Promise<unknown>, day: string): Promise<void> {
  for (const [p, sum] of Object.entries(told)) {
    try {
      const cur = await now(p), got = cur && toldStep(cur, sum, day)
      if (got) await put(cur, got.text, got.step)
    } catch (e) { console.warn(`앱 문서: 초안에서 누른 「승인」을 아직 기록하지 못했습니다 (${p})`, e) }
  }
}
