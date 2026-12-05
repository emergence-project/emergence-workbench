/**
 * 보호 경로 (설정 › 에이전트 › 지침 · 스킬 · 훅, 12/4 D3 · 12/5 할 일 33): 앱 고치기 대화가 고치기 전에 사용자에게 묻는 경로.
 * 연필로 고쳐 저장하면 앱이 PR을 열고, 목록은 그 PR을 합친 뒤에 바뀐다 (서버 protectedEdit.ts)
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { protectedEdit, protectedList } from './api/about'
import { t } from './i18n'
import { Icon } from './icons'

const LIST = ['agent-guide-protected'], EDIT = ['agent-guide-protected-edit']

function Pending() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: EDIT, queryFn: protectedEdit.get, refetchInterval: (x) => (x.state.data?.edit && x.state.data.edit.state !== 'failed' ? 20_000 : false) })
  const act = useMutation({ mutationFn: (head: string | null) => (head === null ? protectedEdit.dismiss() : protectedEdit.merge(head)), onSuccess: (r) => qc.setQueryData(EDIT, r) })
  const e = q.data?.edit
  const error = act.error ?? q.error
  if (!e) return error ? <p className="error-text">{error.message}</p> : null
  const name = e.state === 'opening' ? t('PR 여는 중', 'Opening the PR') : e.state === 'failed' ? t('PR을 열지 못함', 'Could not open the PR')
    : e.ci === 'ok' ? t('승인 기다림', 'Waiting for your approval') : e.ci === 'failed' ? t('검사 실패', 'Checks failed') : t('검사 중', 'Checks running')
  const head = e.head
  return (<>
    <div className="pp-box pp-row pp-state" data-ui="보호 경로 승인">
      <strong>{name}</strong>
      <code>{[...e.added.map((p) => `+ ${p}`), ...e.removed.map((p) => `− ${p}`)].join('  ')}</code>
      {e.url && <a href={e.url} target="_blank" rel="noreferrer">{t('PR 보기', 'View PR')}</a>}
      {e.state === 'waiting' && <button className="btn primary" disabled={e.ci !== 'ok' || !head || act.isPending} onClick={() => head && act.mutate(head)}>{t('승인하고 합치기', 'Approve and merge')}</button>}
      {e.state === 'failed' && <button className="btn" disabled={act.isPending} onClick={() => act.mutate(null)}>{t('닫기', 'Dismiss')}</button>}
    </div>
    {(e.error ?? error?.message) && <p className="error-text">{e.error ?? error?.message}</p>}
  </>)
}

export function ProtectedPaths() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: LIST, queryFn: protectedList })
  const pending = useQuery({ queryKey: EDIT, queryFn: protectedEdit.get })
  const [draft, setDraft] = useState<string[][] | null>(null)
  const [to, setTo] = useState(0)
  const [path, setPath] = useState('')
  const save = useMutation({ mutationFn: protectedEdit.save, onSuccess: (r) => { qc.setQueryData(EDIT, r); setDraft(null) } })
  const groups = q.data?.groups
  const add = () => {
    const p = path.trim()
    if (!p || !draft || draft.flat().includes(p)) return
    setDraft(draft.map((g, i) => (i === to ? [...g, p] : g)))
    setPath('')
  }
  const same = !!groups && !!draft && draft.flat().join('\n') === groups.flatMap((g) => g.paths).join('\n')
  return (
    <div data-ui="받는 지침 보호 경로">
      <div className="sec-head">
        <h3 className="set-h3">{t('보호 경로', 'Protected paths')}</h3><span className="sp" />
        {groups && q.data?.editable && !draft && pending.data?.edit === null && <button className="icon-btn" data-ui="보호 경로 고치기" title={t('수정', 'Edit')} aria-label={t('보호 경로 수정', 'Edit protected paths')} onClick={() => setDraft(groups.map((g) => [...g.paths]))}>{Icon.pencil}</button>}
        {draft && <>
          <button className="btn" onClick={() => { setDraft(null); save.reset() }}>{t('취소', 'Cancel')}</button>
          <button className="btn primary" disabled={same || save.isPending} onClick={() => save.mutate(draft)}>{t('저장', 'Save')}</button>
        </>}
      </div>
      <p className="set-desc">{draft ? t('저장하면 앱이 공개 저장소에 PR을 엽니다. 합친 뒤에 적용됩니다.', 'Saving opens a PR in the public repository. It applies after the merge.')
        : t('앱 고치기 대화는 이 경로를 고치기 전에 나에게 묻습니다.', 'App fixes conversations ask you before changing these paths.')}</p>
      <Pending />
      {save.error && <p className="error-text">{save.error.message}</p>}
      {q.error && <p className="error-text">{t(`보호 경로를 읽지 못했습니다: ${q.error.message}`, `Could not read the protected paths: ${q.error.message}`)}</p>}
      {q.isLoading && <p className="muted">{t('읽는 중…', 'Loading…')}</p>}
      {q.data && !q.data.paths && <p className="error-text">{t('보호 목록을 읽지 못해, 앱 고치기 대화가 모든 파일을 고치기 전에 묻습니다', 'The protected list could not be read, so App fixes conversations ask before changing any file')}</p>}
      {q.data?.paths && <div className="pp-box">
        {(groups ?? [{ ko: '', en: '', paths: q.data.paths }]).map((g, i) => <div className="pp-row" key={g.ko}>
          {g.ko && <span className="pp-name">{t(g.ko, g.en)}</span>}
          <span className="pp-paths">{(draft?.[i] ?? g.paths).map((p) => <span className="pp-path" key={p}><code>{p}</code>
            {draft && (draft[i]?.length ?? 0) > 1 && <button className="icon-btn" aria-label={t(`${p} 빼기`, `Remove ${p}`)} onClick={() => setDraft(draft.map((x, n) => (n === i ? x.filter((y) => y !== p) : x)))}>×</button>}
          </span>)}</span>
        </div>)}
        {draft && groups && <form className="pp-row pp-add" data-ui="보호 경로 더하기" onSubmit={(e) => { e.preventDefault(); add() }}>
          <select className="rs-select set-pick" aria-label={t('묶음', 'Group')} value={to} onChange={(e) => setTo(Number(e.target.value))}>{groups.map((g, i) => <option key={g.ko} value={i}>{t(g.ko, g.en)}</option>)}</select>
          <input className="input" aria-label={t('경로', 'Path')} placeholder="docs/" value={path} onChange={(e) => setPath(e.target.value)} />
          <button className="btn" disabled={!path.trim()}>{t('추가', 'Add')}</button>
        </form>}
      </div>}
    </div>
  )
}
