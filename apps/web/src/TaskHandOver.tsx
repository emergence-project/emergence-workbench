import { useState, useSyncExternalStore, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { joinPlan, planFields, type PlanKind, type PlanPart } from '@rw/core'
import type { HandedTask } from '@rw/core/contract/agentChats'
import type { TaskV2 } from '@rw/core/contract/tasks'
import { ConflictError, tasksApi, type Task } from './api'
import { useCmdEnter } from './cmdEnter'
import { flash } from './flash'
import { t } from './i18n'
import { Icon } from './icons'
import { MemoText } from './memo'
import { openRight, tiny } from './noteScreen'
import { Banner } from './parts/Banner'
import { Button, TextButton } from './parts/Button'
import { Card, CardLabel, cardClass } from './parts/Card'
import { ListArea } from './parts/ListArea'
import { Tag } from './parts/Tag'
import { qk } from './queries'
import { ReadyArea } from './ReadyArea'
import { RefChips, RefsField } from './RefsField'
import { refsOf, type RefsValue } from './refText'
import { RepoPathContext } from './repoPaths'
import { go } from './router'
import { useStart } from './TaskStart'
import { sayDraft } from './taskStartText'
import { draftMap } from './unsent'

/**
 * 「새 대화에 맡기기」 카드 (12/23 피드백 11:37, 시안 task-handover-card-refs): 맡길 내용을 초안으로 채워 보이고, 사용자가 고쳐서 맡긴다.
 * 작업 문서 옆의 에이전트 칸에 뜨고, 본문의 「새 대화에 맡기기」도 이 카드를 연다. 저절로 맡기지 않는다.
 * 할 말은 새 대화에만 남고, 고친 목표 · 완료 조건 · 계획 · 참고 자료는 작업 문서에도 저장된다(서버 taskStart.ts handOver).
 */

export type Task2 = Task & { v2: TaskV2 }
export const isTask2 = (x: Task | undefined): x is Task2 => !!x?.v2

/** 카드를 연 작업 (`rid/id`). 창에 하나 */
const handing = tiny('')
const keyOf = (rid: string, id: string) => `${rid}/${id}`
export const useHanding = (rid: string, id: string) => useSyncExternalStore(handing.subscribe, handing.get, handing.get) === keyOf(rid, id)
export function openHandOver(rid: string, id: string) { handing.set(keyOf(rid, id)); openRight('agent') }

/** 고친 칸만 쥔다: 고치지 않은 칸은 작업 문서의 지금 글을 따라간다. base = 1절을 고치기 시작할 때 읽은 판 */
interface Draft { say?: string; plan?: PlanPart[]; refs?: RefsValue; base?: string }
const drafts = draftMap<Draft>()

const PLAN_NAME: Record<PlanKind, () => string> = { goal: () => t('목표', 'Goal'), end: () => t('완료 조건', 'Done condition'), plan: () => t('계획', 'Plan') }
const partName = (p: PlanPart) => (p.kind ? PLAN_NAME[p.kind]() : p.head || PLAN_NAME.goal())
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i])

export function HandOverCard({ rid, task }: { rid: string; task: Task2 }) {
  const client = useQueryClient()
  const key = keyOf(rid, task.id)
  const [draft, setDraftState] = useState<Draft>(() => drafts.get(key) ?? {})
  const setDraft = (d: Draft) => { setDraftState(d); if (Object.keys(d).length) drafts.set(key, d); else drafts.delete(key) }
  const { pick, start } = useStart(rid, task.agent)
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState<{ text: string; conflict: boolean } | null>(null)

  const saved = task.v2.sections?.plan ?? ''
  const plan = draft.plan ?? planFields(saved, (k) => PLAN_NAME[k]())
  const text = draft.plan ? joinPlan(draft.plan) : saved
  const say = draft.say ?? sayDraft(task.v2, text)
  const refs = draft.refs ?? { list: task.references, typed: '' }
  const opinions = task.v2.claims.filter((c) => c.verdict === 'send-back' && !c.sentAt)
  const writePart = (i: number, v: string) => setDraft({ ...draft, base: draft.base ?? task.v2.reportHash, plan: plan.map((p, j) => (j === i ? { ...p, text: v } : p)) })

  const refill = () => { setDraft({ ...(draft.say !== undefined && { say: draft.say }), ...(draft.refs && { refs: draft.refs }) }); setFail(null) }
  const close = () => { setDraft({}); handing.set('') }
  const submit = async () => {
    if (busy) return
    setBusy(true); setFail(null)
    const planChanged = draft.plan && text !== joinPlan(planFields(saved, (k) => PLAN_NAME[k]())), references = refsOf(refs)
    try {
      await tasksApi(rid).handOver(task.id, {
        start, say: say.trim(),
        ...(planChanged && { plan: text, baseHash: draft.base ?? task.v2.reportHash }), ...(!same(references, task.references) && { references }),
      })
      drafts.delete(key)
      void client.invalidateQueries({ queryKey: qk.agentChats })
      await client.invalidateQueries({ queryKey: qk.tasks(rid) })
      handing.set('')
      flash(t('새 대화에 맡겼습니다', 'Handed to a new conversation'))
    } catch (e) {
      const conflict = e instanceof ConflictError
      if (conflict) void client.invalidateQueries({ queryKey: qk.tasks(rid) })
      setFail({ conflict, text: e instanceof Error ? e.message : String(e) })
      setBusy(false)
    }
  }
  const sendKey = useCmdEnter(() => void submit())
  // 단추를 누르는 순간 고치던 칸이 그려진 모습으로 돌아가며 자리가 밀리지 않게, 초점을 옮기지 않는다
  const keep = (e: { preventDefault(): void }) => e.preventDefault()
  return (
    <Card className="ac-card ac-fbcard ho-card" data-ui="맡길 내용 카드" top={<><CardLabel>{t('새 대화에 맡길 내용', 'What the new conversation gets')}</CardLabel><Tag line>{t('초안', 'Draft')}</Tag></>}>
      <div className="ac-fbcard-form" onKeyDown={sendKey.onKeyDown} onCompositionEnd={sendKey.onCompositionEnd}>
        <Row label={t('할 말', 'Message')}><ListArea grow rows={2} rid={rid} maxLength={20_000} value={say} aria-label={t('할 말', 'Message')} onText={(v) => setDraft({ ...draft, say: v })} /></Row>
        {plan.map((p, i) => <Row key={`${i}/${p.head}`} label={partName(p)}><ReadyArea label={partName(p)} rid={rid} value={p.text} onText={(v) => writePart(i, v)}
          placeholder={p.kind === 'end' ? t('비우면 에이전트가 제안하고 내가 확인합니다', 'Leave empty: the agent proposes one and you confirm it') : undefined} /></Row>)}
        <Row label={t('참고 자료', 'References')}><RefsField rid={rid} label={t('참고 자료', 'References')} value={refs} onChange={(v) => setDraft({ ...draft, refs: v })} /></Row>
        {opinions.length > 0 && <Row label={t('못 보낸 의견', 'Unsent comments')}><div className="ho-said" data-ui="전달 못 한 의견">{opinions.map((c) => <div key={c.id}><span className="mono">{c.id}</span> · {c.reason}</div>)}</div></Row>}
      </div>
      <p className="muted ac-hint ho-note">{t('목표 · 완료 조건 · 계획 · 참고 자료를 고치면 작업 문서에도 저장합니다.', 'Changes to the goal, done condition, plan and references are saved to the task document too.')}</p>
      {fail && <Banner danger>{t('맡기지 않았습니다. 적은 글은 그대로 있습니다.', 'Not handed over. Your text is still here.')} {fail.text}{fail.conflict && draft.plan && <> <TextButton type="button" onClick={refill}>{t('1절을 지금 문서의 글로 다시 채우기', 'Fill section 1 in again from the document')}</TextButton></>}</Banner>}
      <div className="ac-card-row ac-answers">
        {pick}
        <span className="td-acts ho-acts">
          <Button onMouseDown={keep} disabled={busy} onClick={close}>{t('취소', 'Cancel')}</Button>
          <Button primary onMouseDown={keep} data-tip="⌘↵" disabled={busy} onClick={() => void submit()}>{t('맡기기', 'Hand over')}</Button>
        </span>
      </div>
    </Card>
  )
}

/** 이름 칸과 값. 칸마다 이름표(aria-label)가 있어 label로 묶지 않는다: 그려 보인 칸 안의 링크를 누를 때 입력란으로 초점이 튀지 않게 */
const Row = ({ label, children }: { label: string; children: ReactNode }) => <div className="ac-fbcard-field"><span aria-hidden>{label}</span><div className="ho-value">{children}</div></div>

/** 대화의 첫 말 위에 접혀 있는 「맡긴 작업」: 펼치면 그때 보낸 1절 · 참고 자료 · 의견 */
export function HandedCard({ rid, task }: { rid: string; task: HandedTask }) {
  const [open, setOpen] = useState(false)
  return (
    <li className={cardClass({ line: !open, className: 'ac-card ho-handed' })} data-ui="맡긴 작업">
      <button type="button" className="ac-bar-line" aria-expanded={open} onClick={() => setOpen(!open)}><span className="kcard-ico" aria-hidden>{Icon.task}</span><span className="ac-bar-text">{t('맡긴 작업', 'Task handed over')} · {task.title}</span><span className="muted">{open ? t('접기', 'Hide') : '›'}</span></button>
      {open && <div className="ho-sent">
        {task.plan.trim() && <RepoPathContext.Provider value={{ rid }}><MemoText text={task.plan} /></RepoPathContext.Provider>}
        {task.references.length > 0 && <div><b>{t('참고 자료', 'References')}</b><RefChips rid={rid} list={task.references} /></div>}
        {!!task.opinions?.length && <div className="ho-said"><b>{t('함께 보낸 의견', 'Comments sent along')}</b>{task.opinions.map((o) => <div key={o.id}><span className="mono">{o.id}</span> · {o.text}</div>)}</div>}
        <div><TextButton type="button" onClick={() => go({ page: 'task', rid, task: task.id })}>{t('작업 문서 열기 ›', 'Open the task document ›')}</TextButton></div>
      </div>}
    </li>
  )
}
