import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../api'
import { flash } from '../flash'
import { t } from '../i18n'
import { Icon } from '../icons'
import { qk } from '../queries'
import type { Route } from '../router'
import { draftMap } from '../unsent'
import { recordWrites } from '../useRecordActions'
import { Sheet } from './Sheet'
import { ListArea } from '../parts/ListArea'
import { Segmented } from '../parts/Segmented'
import { Select } from '../parts/Select'
import { Button } from '../parts/Button'
import { Banner } from '../parts/Banner'

const KINDS = ['메모', '할 일', '질문'] as const
type Kind = typeof KINDS[number]
const KIND_NAME: Record<Kind, () => string> = { 메모: () => t('메모', 'Memo'), '할 일': () => t('할 일', 'To-do'), 질문: () => t('질문', 'Question') }

/** 지금 화면의 프로젝트: 프로젝트 화면이면 그것, 아니면 없음 */
const routeProject = (r: Route): string | undefined => ('rid' in r ? r.rid : r.page === 'projects' ? r.project : undefined)

/**
 * 폰의 ＋ 메모 (10/31 폰 시안 ①, 3단계): 읽는 화면에서는 오른쪽 아래 버튼으로 프로젝트 기록(메모 · 할 일 · 질문)을 남긴다.
 * 승인 · 판정 단추가 있는 화면에는 띄우지 않는다(memoFloats). 「차례」에서는 머리의 단추(TurnsMemo)로 연다.
 * 프로젝트는 지금 보는 프로젝트가 먼저 골라져 있다. 쓴 것은 그 프로젝트의 기록 › 이 프로젝트에 붙는다(맥 기록 화면과 같은 파일).
 */
export function PhoneMemo({ route }: { route: Route }) {
  const [open, setOpen] = useState(false)
  if (!memoFloats(route)) return null
  return <>
    <button className="ph-fab" data-ui="폰 메모 버튼" aria-label={t('메모 남기기', 'Write a memo')} onClick={() => setOpen(true)}>{Icon.plus}<span>{t('메모', 'Memo')}</span></button>
    {open && <MemoSheet start={routeProject(route)} onClose={() => setOpen(false)} />}
  </>
}

/**
 * 떠 있는 메모 버튼을 두지 않는 화면.
 * 대화에는 입력란이 있고 설정에는 기록할 곳이 없다. 기록 · 할 일 · 일지는 맨 아래 저장 버튼을 가렸다 (11/29).
 * 차례 · 작업 문서 · 수정 검토 · 흐름은 카드의 승인 단추를, 앱 문서의 물음 한 장은 「답하기」를 가렸다 (12/22 · 12/25)
 */
const NO_FLOAT: ReadonlySet<Route['page']> = new Set<Route['page']>(['agent', 'settings', 'records', 'todo', 'log', 'turns', 'task', 'edits', 'review', 'problems', 'memos'])
export const memoFloats = (r: Pick<Route, 'page'> & { view?: string }): boolean => !NO_FLOAT.has(r.page) && !(r.page === 'docs' && r.view === 'ask')

/** 「차례」 머리의 ＋ 메모: 떠 있으면 카드의 승인 단추를 가려, 대화 탭의 ＋ 새 대화처럼 머리줄에 둔다 (12/22) */
export function TurnsMemo() {
  const [open, setOpen] = useState(false)
  return <>
    <Button data-ui="폰 메모 버튼" onClick={() => setOpen(true)}>{t('＋ 메모', '＋ Memo')}</Button>
    {open && <MemoSheet onClose={() => setOpen(false)} />}
  </>
}

/** 고를 수 있는 프로젝트: 끝난 것은 빼되, 지금 보는 프로젝트는 끝났어도 둔다 */
export const memoProjects = <R extends { id: string; available: boolean; state: string }>(list: R[], start?: string): R[] =>
  list.filter((r) => r.available && (r.state !== 'done' || r.id === start))
/** 고른 프로젝트가 목록에 없으면(없는 폴더 등) 첫 프로젝트 */
export const memoProject = (projects: { id: string }[], picked?: string): string | undefined =>
  (projects.some((r) => r.id === picked) ? picked : projects[0]?.id)

/** 적던 메모: 시트를 닫아도 남고, 다시 열면 적던 프로젝트 · 종류 그대로 이어 쓴다. 저장하면 지운다 (12/22) */
const unsentMemo = draftMap<{ rid?: string; kind: Kind; text: string }>()

function MemoSheet({ start, onClose }: { start?: string; onClose(): void }) {
  const projects = memoProjects(useQuery({ queryKey: qk.researches, queryFn: () => api.researches() }).data?.researches ?? [], start)
  const [kept] = useState(() => unsentMemo.get('memo'))
  const [picked, setPicked] = useState(kept ? kept.rid : start)
  const rid = memoProject(projects, picked)
  const project = projects.find((r) => r.id === rid)
  const [kind, setKind] = useState<Kind>(kept?.kind ?? '메모')
  const [text, setText] = useState(kept?.text ?? '')
  useEffect(() => { if (text) unsentMemo.set('memo', { rid, kind, text }); else unsentMemo.delete('memo') }, [rid, kind, text])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const save = async () => {
    if (!project || !text.trim()) return
    setBusy(true); setError(null)
    try {
      await recordWrites(project.id).add('project', { kind, text: text.trim(), title: project.title })
      flash(t(`${kind} 저장됨 — 기록 · ${project.title}`, `${KIND_NAME[kind]()} saved to records · ${project.title}`))
      unsentMemo.delete('memo')
      onClose()
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  return (
    <Sheet head={t('메모 남기기', 'Write a memo')} ui="폰 메모 시트" onClose={onClose}>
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
    </Sheet>
  )
}
