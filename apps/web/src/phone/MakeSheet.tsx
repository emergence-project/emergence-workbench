import { useEffect, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api'
import { NewChat } from '../AgentChats'
import { flash } from '../flash'
import { projectColor } from '../format'
import { t } from '../i18n'
import { Icon } from '../icons'
import { Banner } from '../parts/Banner'
import { Button } from '../parts/Button'
import { Empty } from '../parts/Empty'
import { ListArea } from '../parts/ListArea'
import { Segmented } from '../parts/Segmented'
import { Select } from '../parts/Select'
import { qk } from '../queries'
import { go } from '../router'
import { like } from '../store'
import { createNoteAsk } from '../Topics'
import { keptDrafts } from '../unsent'
import { useMemos } from '../useMemos'
import { recordWrites } from '../useRecordActions'
import { PhoneLine } from './lines'
import { NewTask } from './NewTask'
import { afterSheet } from '../phoneBack'
import { Sheet } from './Sheet'

const KINDS = ['메모', '할 일', '질문'] as const
type Kind = typeof KINDS[number]
const KIND_NAME: Record<Kind, () => string> = { 메모: () => t('메모', 'Memo'), '할 일': () => t('할 일', 'To-do'), 질문: () => t('질문', 'Question') }
/** 프로젝트를 먼저 고르고, 시트를 닫은 뒤 맥과 같은 창에서 만드는 것 */
type InProject = '작업' | '노트'
/** ＋ 시트의 단계: 무엇을 만들지 고르기 → 그것을 쓰기 (작업 · 노트는 어느 프로젝트인지 고르기) */
export type MakeStep = 'pick' | Kind | '대화' | InProject

const PICKS: { step: Exclude<MakeStep, 'pick'> | '프로젝트'; icon: ReactNode; name: () => string; sub: () => string }[] = [
  { step: '대화', icon: Icon.sparkList, name: () => t('대화', 'Conversation'), sub: () => t('에이전트에게 바로 말합니다', 'Talk to an agent now') },
  { step: '작업', icon: Icon.task, name: () => t('작업 맡기기', 'Delegate a task'), sub: () => t('에이전트가 끝까지 하고 결과를 냅니다', 'An agent works it through and reports') },
  { step: '메모', icon: Icon.memo, name: KIND_NAME.메모, sub: () => t('떠오른 생각을 적습니다. 프로젝트가 없어도 됩니다', 'Write down a thought, with or without a project') },
  { step: '할 일', icon: Icon.todo, name: KIND_NAME['할 일'], sub: () => t('프로젝트의 할 일에 더합니다', "Add to a project's to-dos") },
  { step: '질문', icon: Icon.ask, name: KIND_NAME.질문, sub: () => t('에이전트가 답합니다', 'An agent answers') },
  { step: '노트', icon: Icon.manuscript, name: () => t('노트', 'Note'), sub: () => t('프로젝트에 빈 노트를 만듭니다', 'Creates an empty note in a project') },
  { step: '프로젝트', icon: Icon.folder, name: () => t('새 프로젝트', 'New project'), sub: () => t('폴더나 GitHub 저장소를 등록합니다', 'Registers a folder or a GitHub repository') },
]

/** 시트의 제목과 부위 이름 */
const RECORD: [string, string] = [t('기록 남기기', 'Add a record'), '폰 메모 시트']
const HEADS: Record<MakeStep, [string, string]> = {
  pick: [t('새로 만들기', 'Create'), '새로 만들기 시트'], 대화: [t('새 대화', 'New conversation'), '새 대화 시트'],
  작업: [t('어느 프로젝트에 맡길까요?', 'Which project is the task for?'), '만들 프로젝트 시트'], 노트: [t('어느 프로젝트에 만들까요?', 'Which project gets the note?'), '만들 프로젝트 시트'],
  메모: RECORD, '할 일': RECORD, 질문: RECORD,
}

/** 새 노트: 이름을 묻고 만든 뒤 연다 (맥의 첫 화면 · 주제 화면과 같은 길) */
export function useNewNote(): (rid: string, topic?: { id: string; title: string }) => Promise<void> {
  const client = useQueryClient()
  return (rid, topic) => createNoteAsk(api.research(rid), rid, topic ?? null, () => void client.invalidateQueries({ queryKey: qk.project(rid) }), flash,
    (e) => flash(e instanceof Error ? e.message : String(e), undefined, { error: true }))
}

/**
 * 폰에서 새로 만드는 것은 모두 ＋ 하나로 (12/26 승인, 작업 · 노트 · 새 프로젝트는 2027-01-02 승인 시안 phone-places): 메모 · 할 일 · 질문은 프로젝트 기록에, 대화는 에이전트에게.
 * 지금 보는 프로젝트가 먼저 골라져 있다(rid). 단계가 바뀌어도 시트는 하나다: 시트를 닫고 새로 열면 뒤로 가기 자리가 엇갈린다(Sheet.tsx).
 * 작업 · 노트 · 새 프로젝트는 맥과 같은 창을 쓰므로 시트를 먼저 거둔다.
 */
export function MakeSheet({ rid, first = 'pick', onRegister, onClose }: { rid?: string; first?: MakeStep; /** 프로젝트를 등록하는 창을 연다. 없으면 그 줄이 없다 */ onRegister?(): void; onClose(): void }) {
  const [step, setStep] = useState<MakeStep>(first)
  /** 시트를 거둔 뒤: 맡길 창을 연 프로젝트, 노트는 이름을 묻는 동안 빈 자리 */
  const [after, setAfter] = useState<{ task?: string } | null>(null)
  const newNote = useNewNote()
  const projects = memoProjects(useQuery({ queryKey: qk.researches, queryFn: () => api.researches() }).data?.researches ?? [], rid)
  const pick = (to: typeof PICKS[number]['step']) => {
    if (to !== '프로젝트') return setStep(to)
    onClose()
    if (onRegister) afterSheet(onRegister)
  }
  const place = (kind: InProject, at: string) => {
    setAfter({})
    afterSheet(() => { if (kind === '작업') setAfter({ task: at }); else { onClose(); void newNote(at) } })
  }
  if (after) return after.task ? <NewTask rid={after.task} onClose={onClose} /> : null
  const [head, ui] = HEADS[step]
  return (
    <Sheet head={head} ui={ui} onClose={onClose}>
      {step === 'pick' ? <div className="ph-menu">{PICKS.filter((p) => p.step !== '프로젝트' || onRegister).map((p) => <PhoneLine key={p.step} plain ui="만들 것" item={p.step} icon={p.icon} title={p.name()} sub={p.sub()} onClick={() => pick(p.step)} />)}</div>
        : step === '대화' ? <NewChat rid={rid} onCreated={(c) => { go({ page: 'agent', id: c.id }); onClose() }} />
        : step === '작업' || step === '노트' ? <div className="ph-menu">
          {projects.map((p) => <PhoneLine key={p.id} plain ui="만들 프로젝트" item={p.title} color={projectColor(p.id, p.color)} title={p.title} onClick={() => place(step, p.id)} />)}
          {!projects.length && <Empty className="ph-empty">{t('프로젝트가 없습니다. ＋의 「새 프로젝트」로 먼저 등록하세요.', 'No projects. Register one first with "New project" in ＋.')}</Empty>}
        </div>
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

/** 고르기 상자의 「프로젝트 없음」 */
const NO_PROJECT = '-'

/** 적던 메모: 시트를 닫아도 남고, 다시 열면 적던 프로젝트 그대로 이어 쓴다. 저장하면 지운다 (12/22) */
const unsentMemo = keptDrafts<{ rid?: string; text: string }>('phone-memo', like({ text: '' }))

/** 기록 쓰기: 쓴 것은 그 프로젝트의 기록 › 이 프로젝트에 붙는다 (맥 기록 화면과 같은 파일) */
function MemoForm({ start, kind: first, onDone }: { start?: string; kind: Kind; onDone(): void }) {
  const projects = memoProjects(useQuery({ queryKey: qk.researches, queryFn: () => api.researches() }).data?.researches ?? [], start)
  const [kept] = useState(() => unsentMemo.get('memo'))
  const [picked, setPicked] = useState(kept ? kept.rid : start)
  const [kind, setKind] = useState<Kind>(first)
  // 프로젝트 없는 메모 (2027-01-02 승인 시안 phone-places): 홈의 달력 메모와 같은 목록에 남는다. 할 일 · 질문은 프로젝트의 기록이라 고를 수 없다
  const memos = useMemos(), free = kind === '메모' && !!memos.data?.on
  const rid = free && (picked === NO_PROJECT || !projects.length) ? NO_PROJECT : memoProject(projects, picked)
  const project = projects.find((r) => r.id === rid)
  const [text, setText] = useState(kept?.text ?? '')
  useEffect(() => { if (text) unsentMemo.set('memo', { rid, text }); else unsentMemo.delete('memo') }, [rid, text])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const save = async () => {
    if (!text.trim()) return
    if (rid === NO_PROJECT) {
      // 실패하면 useMemos가 까닭을 알리고, 적던 글은 그대로 남는다
      if (!await memos.add(text.trim())) return
      flash(t('메모 저장됨 — 달력 · 메모', 'Memo saved to Calendar and memos'), { label: t('보기', 'View'), run: () => go({ page: 'memos' }) })
      unsentMemo.delete('memo')
      return onDone()
    }
    if (!project) return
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
      {free && <option value={NO_PROJECT}>{t('프로젝트 없음 (달력 · 메모)', 'No project (Calendar and memos)')}</option>}
      {projects.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
    </Select>
    <Segmented className="ph-seg" role="radiogroup" aria-label={t('종류', 'Kind')}>
      {KINDS.map((k) => <button key={k} role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{KIND_NAME[k]()}</button>)}
    </Segmented>
    <ListArea className="fbp-input ph-memo-text" rows={5} autoFocus value={text} onText={setText}
      placeholder={kind === '질문' ? t('에이전트에게 물을 것', 'What to ask the agent') : kind === '할 일' ? t('할 일', 'To-do') : t('메모', 'Memo')} aria-label={KIND_NAME[kind]()} />
    <Button primary lg className="ph-memo-save" disabled={busy || memos.busy || !rid || !text.trim()} onClick={() => void save()}>{t('저장', 'Save')}</Button>
  </>
}
