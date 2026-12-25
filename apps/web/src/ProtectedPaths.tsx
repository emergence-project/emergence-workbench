/**
 * 보호 경로 (앱 문서 › 에이전트 지침 › 잠긴 글 목록, 12/4 D3 · 12/5 할 일 33): 앱 고치기 대화가 고치기 전에 사용자에게 묻는 경로.
 * 연필을 누르면 경로(고정 경로 빼고) · 묶음 설명을 그 자리에서 고치고, Finder · 탐색기로 폴더를 고를 수 있다 (12/8).
 * 저장하면 앱이 PR을 열고, 목록은 사용자가 GitHub에서 그 PR을 합친 뒤에 바뀐다 (서버 protectedEdit.ts)
 */
import { useState } from 'react'
import { FIXED_PROTECTED, PROTECTED_LIST_FILE } from '@rw/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { protectedEdit, protectedList } from './api/about'
import { pickFolderLabel, t } from './i18n'
import { go } from './router'
import { Icon } from './icons'
import { Button, IconButton, TextButton } from './parts/Button'
import { Select } from './parts/Select'
import { SecHead } from './parts/PageHead'
import { ListArea } from './parts/ListArea'

/** 빼지 못하는 경로 (core protected-edit.ts) */
const FIXED = new Set<string>(FIXED_PROTECTED)
const LIST = ['agent-guide-protected'], EDIT = ['agent-guide-protected-edit']

function Pending() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: EDIT, queryFn: protectedEdit.get, refetchInterval: (x) => (x.state.data?.edit && x.state.data.edit.state !== 'failed' ? 20_000 : false) })
  const act = useMutation({ mutationFn: protectedEdit.dismiss, onSuccess: (r) => qc.setQueryData(EDIT, r) })
  const e = q.data?.edit
  const error = act.error ?? q.error
  if (!e) return error ? <p className="error-text">{error.message}</p> : null
  const name = e.state === 'opening' ? t('PR 여는 중', 'Opening the PR') : e.state === 'failed' ? t('PR을 열지 못함', 'Could not open the PR')
    : e.ci === 'ok' ? t('승인 기다림', 'Waiting for your approval') : e.ci === 'failed' ? t('검사 실패', 'Checks failed') : e.ci === 'running' ? t('검사 중', 'Checks running') : t('PR 열림', 'PR open')
  return (<>
    <div className="pp-box pp-row pp-state" data-ui="보호 경로 승인">
      <strong>{name}</strong>
      <code>{[...e.added.map((p) => `+ ${p}`), ...e.removed.map((p) => `− ${p}`), ...(e.relabeled ?? []).map((r) => `「${r.from}」 → 「${r.to}」`)].join('  ')}</code>
      {e.url ? <a href={e.url} target="_blank" rel="noreferrer">{t('GitHub에서 합치기', 'Merge on GitHub')}</a> : e.pr && <span>PR #{e.pr}</span>}
      {e.state === 'failed' && <Button disabled={act.isPending} onClick={() => act.mutate()}>{t('닫기', 'Dismiss')}</Button>}
    </div>
    {(e.error ?? error?.message) && <p className="error-text">{e.error ?? error?.message}</p>}
  </>)
}

/** 고칠 묶음: fixed는 처음부터 고정 경로였던 줄 (고쳐 쓴 글이 고정 경로와 같아져도 칸이 사라지지 않게) */
interface Draft { label: string; paths: { p: string; fixed: boolean }[] }

/** 갈래의 짧은 이름 (명세 133 PR 3): 목록의 설명은 에이전트가 읽는 영어 글이라, 화면은 그 갈래에 늘 있는 고정 경로로 알아보고 짧게 보인다. 모르는 갈래는 적힌 글 그대로 */
const GROUP_NAMES: [string, () => string][] = [
  ['.agents/rules/', () => t('지침과 원칙', 'Guidance and principles')],
  ['.agents/goals/', () => t('목표 · 결정 · 관리 글', 'Goals, decisions, upkeep')],
  ['scripts/ci/', () => t('CI와 검사', 'CI and checks')],
  ['~/.config/research-workspace/', () => t('이 컴퓨터의 설정과 앱 폴더', 'Settings and app folder on this computer')],
]
export const lockGroupName = (g: { ko: string; en: string; paths: readonly string[] }): string => GROUP_NAMES.find(([p]) => g.paths.includes(p))?.[1]() ?? t(g.ko, g.en)

/** page = 「잠긴 글 목록」 화면에 놓을 때: 제목과 설명은 그 화면이 보인다 */
export function ProtectedPaths({ page }: { page?: boolean }) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: LIST, queryFn: protectedList })
  const pending = useQuery({ queryKey: EDIT, queryFn: protectedEdit.get })
  const [draft, setDraft] = useState<Draft[] | null>(null)
  const [to, setTo] = useState(0)
  const [path, setPath] = useState('')
  const [picking, setPicking] = useState(false)
  const [pickError, setPickError] = useState<string | null>(null)
  const save = useMutation({ mutationFn: (d: Draft[]) => protectedEdit.save(d.map((g) => g.paths.map((x) => x.p.trim())), d.map((g) => g.label.trim())), onSuccess: (r) => { qc.setQueryData(EDIT, r); setDraft(null) } })
  const groups = q.data?.groups
  const setGroup = (i: number, f: (g: Draft) => Draft) => draft && setDraft(draft.map((g, n) => (n === i ? f(g) : g)))
  const add = (p0: string, at = to) => {
    const p = p0.trim()
    if (!p || !draft || draft.some((g) => g.paths.some((x) => x.p.trim() === p))) return
    setGroup(at, (g) => ({ ...g, paths: [...g.paths, { p, fixed: false }] }))
    setPath('')
  }
  /** Finder · 탐색기로 폴더를 골라 then에 넘긴다 (서버가 저장소 기준 · ~/ 꼴로 바꿔 준다) */
  const pick = async (then: (p: string) => void) => {
    setPicking(true); setPickError(null)
    try { const r = await protectedEdit.pick(); if (r.path) then(r.path) } catch (e) { setPickError((e as Error).message) } finally { setPicking(false) }
  }
  const pickBtn = (then: (p: string) => void, label?: string) => (
    <Button type="button" data-ui="보호 경로 폴더 고르기" disabled={picking} onClick={() => void pick(then)}>{picking ? t('고르는 중…', 'Choosing…') : label ?? pickFolderLabel()}</Button>
  )
  const same = !!groups && !!draft && JSON.stringify(draft.map((g) => [g.label.trim(), g.paths.map((x) => x.p.trim())])) === JSON.stringify(groups.map((g) => [g.ko, g.paths]))
  const source = <TextButton data-ui="보호 경로 정본" onClick={() => go({ page: 'docs', view: 'doc', id: PROTECTED_LIST_FILE })}>{PROTECTED_LIST_FILE}</TextButton>
  return (
    <div data-ui="받는 지침 보호 경로">
      <SecHead>
        {!page && <h3 className="set-h3">{t('잠긴 글 목록', 'Locked texts')}</h3>}<span className="sp" />
        {groups && q.data?.editable && !draft && pending.data?.edit === null && <IconButton data-ui="보호 경로 고치기" title={t('수정', 'Edit')} aria-label={t('잠긴 글 목록 수정', 'Edit locked texts')} onClick={() => setDraft(groups.map((g) => ({ label: g.ko, paths: g.paths.map((p) => ({ p, fixed: FIXED.has(p) })) })))}>{Icon.pencil}</IconButton>}
        {draft && <>
          <Button onClick={() => { setDraft(null); save.reset(); setPickError(null) }}>{t('취소', 'Cancel')}</Button>
          <Button primary disabled={same || save.isPending || draft.some((g) => !g.label.trim() || g.paths.some((x) => !x.p.trim()))} onClick={() => save.mutate(draft)}>{t('저장', 'Save')}</Button>
        </>}
      </SecHead>
      <p className="set-desc">{draft
        ? t('경로와 묶음 설명을 그 자리에서 고칩니다. 고정 경로(회색)는 검사가 목록에 있어야 한다고 정해 고치거나 빼지 못합니다. 저장하면 앱이 공개 저장소에 PR을 엽니다. 합친 뒤에 적용됩니다.', 'Edit paths and group descriptions in place. Fixed paths (grey) must stay in the list for the checks, so they cannot be changed or removed. Saving opens a PR in the public repository. It applies after the merge.')
        : t('앱 고치기 대화는 이 경로를 고치기 전에 사용자에게 묻습니다.', 'App fixes conversations ask the user before changing these paths.')} {t('정본:', 'Source:')} {source}</p>
      <Pending />
      {(save.error ?? pickError) && <p className="error-text">{save.error?.message ?? pickError}</p>}
      {q.error && <p className="error-text">{t(`잠긴 글 목록을 읽지 못했습니다: ${q.error.message}`, `Could not read the list of locked texts: ${q.error.message}`)}</p>}
      {q.isLoading && <p className="muted">{t('읽는 중…', 'Loading…')}</p>}
      {q.data && !q.data.paths && <p className="error-text">{t('잠긴 글 목록을 읽지 못해, 앱 고치기 대화가 모든 파일을 고치기 전에 묻습니다', 'The list of locked texts could not be read, so App fixes conversations ask before changing any file')}</p>}
      {q.data?.paths && <div className="pp-box">
        {(groups ?? [{ ko: '', en: '', paths: q.data.paths }]).map((g, i) => {
          const d = draft?.[i]
          return <div className="pp-row" key={g.ko}>
            {g.ko && !(d && lockGroupName(g) === t(g.ko, g.en)) && <span className="pp-name" title={t(g.ko, g.en)}>{lockGroupName(g)}</span>}
            {d && <ListArea grow rows={1} className="input pp-name" data-ui="보호 경로 묶음 설명" aria-label={t(`${lockGroupName(g)}: 에이전트가 읽는 설명`, `${lockGroupName(g)}: description for agents`)} value={d.label} maxLength={120} onText={(v) => setGroup(i, (x) => ({ ...x, label: v.replace(/[`:\n]/g, '') }))} />}
            <span className="pp-paths">{(d?.paths ?? g.paths.map((p) => ({ p, fixed: true }))).map(({ p, fixed }, n) => <span className="pp-path" key={d ? n : p}>
              {d && !fixed
                ? <>
                  <input className="input pp-path-input" aria-label={t('경로', 'Path')} value={p} size={Math.max(8, p.length + 1)} onChange={(e) => setGroup(i, (x) => ({ ...x, paths: x.paths.map((y, m) => (m === n ? { ...y, p: e.target.value } : y)) }))} />
                  <IconButton data-ui="보호 경로 폴더로 바꾸기" title={pickFolderLabel()} aria-label={t(`${p}를 고른 폴더로 바꾸기`, `Replace ${p} with a chosen folder`)} disabled={picking} onClick={() => void pick((v) => setGroup(i, (x) => ({ ...x, paths: x.paths.map((y, m) => (m === n ? { ...y, p: v } : y)) })))}>{Icon.repo}</IconButton>
                  {d.paths.length > 1 && <IconButton aria-label={t(`${p} 제거`, `Remove ${p}`)} onClick={() => setGroup(i, (x) => ({ ...x, paths: x.paths.filter((_, m) => m !== n) }))}>×</IconButton>}
                </>
                : <code className={d ? 'pp-fixed' : undefined} title={d ? t('고정 경로: 검사가 목록에 있어야 한다고 정함', 'Fixed path: the checks require it in the list') : undefined}>{p}</code>}
            </span>)}</span>
          </div>
        })}
        {draft && groups && <form className="pp-row pp-add" data-ui="보호 경로 더하기" onSubmit={(e) => { e.preventDefault(); add(path) }}>
          <Select className="set-pick" aria-label={t('묶음', 'Group')} value={to} onChange={(e) => setTo(Number(e.target.value))}>{draft.map((g, i) => <option key={i} value={i}>{groups[i] ? lockGroupName(groups[i]) : g.label}</option>)}</Select>
          <input className="input" aria-label={t('경로', 'Path')} placeholder="docs/" value={path} onChange={(e) => setPath(e.target.value)} />
          {pickBtn((p) => add(p))}
          <Button disabled={!path.trim()}>{t('추가', 'Add')}</Button>
        </form>}
      </div>}
    </div>
  )
}
