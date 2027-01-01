import { useEffect, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../api'
import { NewChat } from '../AgentChats'
import { flash } from '../flash'
import { t } from '../i18n'
import { Icon } from '../icons'
import { Banner } from '../parts/Banner'
import { Button } from '../parts/Button'
import { ListArea } from '../parts/ListArea'
import { Segmented } from '../parts/Segmented'
import { Select } from '../parts/Select'
import { qk } from '../queries'
import { go } from '../router'
import { like } from '../store'
import { keptDrafts } from '../unsent'
import { recordWrites } from '../useRecordActions'
import { PhoneLine } from './lines'
import { Sheet } from './Sheet'

const KINDS = ['메모', '할 일', '질문'] as const
type Kind = typeof KINDS[number]
const KIND_NAME: Record<Kind, () => string> = { 메모: () => t('메모', 'Memo'), '할 일': () => t('할 일', 'To-do'), 질문: () => t('질문', 'Question') }
/** ＋ 시트의 단계: 무엇을 만들지 고르기 → 그것을 쓰기 */
export type MakeStep = 'pick' | Kind | '대화'

const PICKS: { step: Exclude<MakeStep, 'pick'>; icon: ReactNode; name: () => string; sub: () => string }[] = [
  { step: '메모', icon: Icon.memo, name: KIND_NAME.메모, sub: () => t('떠오른 생각을 프로젝트에 남깁니다', 'Leave a thought in a project') },
  { step: '할 일', icon: Icon.todo, name: KIND_NAME['할 일'], sub: () => t('프로젝트의 할 일에 더합니다', "Add to a project's to-dos") },
  { step: '질문', icon: Icon.ask, name: KIND_NAME.질문, sub: () => t('에이전트가 답합니다', 'An agent answers') },
  { step: '대화', icon: Icon.sparkList, name: () => t('대화', 'Conversation'), sub: () => t('에이전트에게 바로 말합니다', 'Talk to an agent now') },
]

/**
 * 폰에서 새로 만드는 것은 모두 ＋ 하나로 (12/26 승인): 메모 · 할 일 · 질문은 프로젝트 기록에, 대화는 에이전트에게.
 * 지금 보는 프로젝트가 먼저 골라져 있다(rid). 단계가 바뀌어도 시트는 하나다: 시트를 닫고 새로 열면 뒤로 가기 자리가 엇갈린다(Sheet.tsx).
 */
export function MakeSheet({ rid, first = 'pick', onClose }: { rid?: string; first?: MakeStep; onClose(): void }) {
  const [step, setStep] = useState<MakeStep>(first)
  const head = step === 'pick' ? t('새로 만들기', 'Create') : step === '대화' ? t('새 대화', 'New conversation') : t('기록 남기기', 'Add a record')
  return (
    <Sheet head={head} ui={step === 'pick' ? '새로 만들기 시트' : step === '대화' ? '새 대화 시트' : '폰 메모 시트'} onClose={onClose}>
      {step === 'pick' ? <div className="ph-menu">{PICKS.map((p) => <PhoneLine key={p.step} plain ui="만들 것" item={p.step} icon={p.icon} title={p.name()} sub={p.sub()} onClick={() => setStep(p.step)} />)}</div>
        : step === '대화' ? <NewChat rid={rid} onCreated={(c) => { go({ page: 'agent', id: c.id }); onClose() }} />
        : <MemoForm start={rid} kind={step} onDone={onClose} />}
    </Sheet>
  )
}

/** 고를 수 있는 프로젝트: 끝난 것은 빼되, 지금 보는 프로젝트는 끝났어도 둔다 */
export const memoProjects = <R extends { id: string; available: boolean; state: string }>(list: R[], start?: string): R[] =>
  list.filter((r) => r.available && (r.state !== 'done' || r.id === start))
/** 고른 프로젝트가 목록에 없으면(없는 폴더 등) 첫 프로젝트 */
export const memoProject = (projects: { id: string }[], picked?: string): string | undefined =>
  (projects.some((r) => r.id === picked) ? picked : projects[0]?.id)

/** 적던 메모: 시트를 닫아도 남고, 다시 열면 적던 프로젝트 그대로 이어 쓴다. 저장하면 지운다 (12/22) */
const unsentMemo = keptDrafts<{ rid?: string; text: string }>('phone-memo', like({ text: '' }))

/** 기록 쓰기: 쓴 것은 그 프로젝트의 기록 › 이 프로젝트에 붙는다 (맥 기록 화면과 같은 파일) */
function MemoForm({ start, kind: first, onDone }: { start?: string; kind: Kind; onDone(): void }) {
  const projects = memoProjects(useQuery({ queryKey: qk.researches, queryFn: () => api.researches() }).data?.researches ?? [], start)
  const [kept] = useState(() => unsentMemo.get('memo'))
  const [picked, setPicked] = useState(kept ? kept.rid : start)
  const rid = memoProject(projects, picked)
  const project = projects.find((r) => r.id === rid)
  const [kind, setKind] = useState<Kind>(first)
  const [text, setText] = useState(kept?.text ?? '')
  useEffect(() => { if (text) unsentMemo.set('memo', { rid, text }); else unsentMemo.delete('memo') }, [rid, text])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const save = async () => {
    if (!project || !text.trim()) return
    setBusy(true); setError(null)
    try {
      await recordWrites(project.id).add('project', { kind, text: text.trim(), title: project.title })
      flash(t(`${kind} 저장됨 — 기록 · ${project.title}`, `${KIND_NAME[kind]()} saved to records · ${project.title}`))
      unsentMemo.delete('memo')
      onDone()
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  return <>
    {error && <Banner danger>{error}</Banner>}
    <Select lg className="ph-memo-project" aria-label={t('프로젝트', 'Project')} value={rid ?? ''} onChange={(e) => setPicked(e.target.value)}>
      {projects.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
    </Select>
    <Segmented className="ph-seg" role="radiogroup" aria-label={t('종류', 'Kind')}>
      {KINDS.map((k) => <button key={k} role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{KIND_NAME[k]()}</button>)}
    </Segmented>
    <ListArea className="fbp-input ph-memo-text" rows={5} autoFocus value={text} onText={setText}
      placeholder={kind === '질문' ? t('에이전트에게 물을 것', 'What to ask the agent') : kind === '할 일' ? t('할 일', 'To-do') : t('메모', 'Memo')} aria-label={KIND_NAME[kind]()} />
    <Button primary lg className="ph-memo-save" disabled={busy || !project || !text.trim()} onClick={() => void save()}>{t('저장', 'Save')}</Button>
  </>
}
