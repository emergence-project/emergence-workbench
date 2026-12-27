import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ConflictError } from './api'
import type { GuideDoc } from './api'
import { flash } from './flash'
import { Icon } from './icons'
import { openAppLabel, t } from './i18n'
import { Button, IconButton, TextButton } from './parts/Button'
import { Empty } from './parts/Empty'
import { PaneHead } from './parts/PageHead'
import { Tag } from './parts/Tag'
import { qk } from './queries'
import { RepoFileTab, RepoMarkdown } from './RepoFileTab'
import { go, type Route } from './router'

/**
 * 프로젝트의 지침 파일 (명세 126): 맨 위 AGENTS.md · CLAUDE.md와 workbench/rules/의 규칙.
 * 규칙 쪽 맨 위의 목록과 가운데 탭(읽기 · 연필로 고치기 · 잠그기)이 같은 목록을 읽는다.
 * 고치기와 잠금은 사용자만 한다(서버가 에이전트의 요청을 거절한다). 공통 규칙은 설정 › 에이전트 › 공통 규칙에서 고친다.
 */

/** AGENTS.md는 파일 알림이 없어 화면을 열 때마다 다시 받는다. 받는 동안은 앞의 것을 보인다 */
export const useGuides = (rid: string) => useQuery({ queryKey: qk.guides(rid), queryFn: () => api.research(rid).guides(), staleTime: 0 })

/** 지금 화면이 지침 파일 탭인가: 왼쪽 목록의 「규칙」 줄을 켠다 */
export const isGuideRoute = (r: Route): boolean => r.page === 'file' && /^(AGENTS|CLAUDE)\.md$|^workbench\/rules\/[^/]+\.md$/.test(r.path)

const RULES = 'workbench/rules/'
const LockedTag = () => <Tag title={t('사용자가 잠근 지침입니다. 잠금을 풀기 전에는 앱에서 고치지 않습니다', 'You locked this guidance. The app does not edit it until you unlock it')}>{t('잠김', 'Locked')}</Tag>

/** 규칙 쪽 맨 위의 지침 파일 목록 (12/23 사용자가 고른 시안 B): 누르면 가운데 탭으로 연다. 공통 규칙 줄은 설정으로 간다 */
export function GuideSection({ rid }: { rid: string }) {
  const { data, error } = useGuides(rid)
  const files = data?.files
  return <section className="info-sec" data-ui="지침 파일 목록">
    <h2>{t('지침 파일', 'Guidance files')} <span className="muted">{files ? files.length : '…'}</span></h2>
    {error && <p className="error-text">{t(`지침을 읽지 못했습니다: ${error.message}`, `Could not read the guidance: ${error.message}`)}</p>}
    {files && !files.some((f) => f.file === 'AGENTS.md') && <p className="muted info-note">{t('저장소 맨 위에 AGENTS.md가 없습니다', 'No AGENTS.md at the top of the repository')}</p>}
    <ul className="info-list">
      {files?.map((f) => {
        const rule = f.file.startsWith(RULES)
        return <li key={f.file}><button className="info-row" data-ui="지침 파일 줄" data-ui-item={f.file} title={f.file} onClick={() => go({ page: 'file', rid, path: f.file })}>
          <span className="info-row-title">{rule ? f.title : <code>{f.file}</code>}</span>{f.locked && <LockedTag />}
          <span className="muted info-row-meta">{rule ? `${f.file.slice(RULES.length)} · ${t('필요할 때 읽음', 'Read when needed')}` : t('늘 읽음', 'Always read')}</span>
        </button></li>
      })}
      <li><button className="info-row" data-ui="공통 규칙 줄" title={t('모든 연구 저장소의 에이전트가 먼저 읽는 규칙. 설정에서 고칩니다', 'Rules agents in every research repository read first. Edited in Settings')} onClick={() => go({ page: 'settings', part: 'agents', sub: 'rules' })}>
        <span className="info-row-title">{t('공통 규칙 ›', 'Common rules ›')}</span><span className="muted info-row-meta">{t('모든 프로젝트 · 설정에서 수정', 'All projects · edited in Settings')}</span>
      </button></li>
    </ul>
  </section>
}

/** 저장하지 않은 글: 탭을 닫거나 다른 프로젝트에 다녀와도 남는다 (앱을 새로 고치면 사라진다) */
const drafts = new Map<string, { text: string; base: string }>()

/** 파일 탭: 지침 파일이면 잠글 수 있는 지침 탭, 아니면 저장소 파일 탭 */
export function FileTab({ rid, path }: { rid: string; path: string }) {
  const maybe = isGuideRoute({ page: 'file', rid, path })
  const guides = useQuery({ queryKey: qk.guides(rid), queryFn: () => api.research(rid).guides(), staleTime: 0, enabled: maybe })
  if (maybe && guides.isLoading) return <div className="ws-doc" />
  return maybe && guides.data?.files.some((f) => f.file === path) ? <GuideTab rid={rid} path={path} /> : <RepoFileTab key={`${rid}/${path}`} rid={rid} path={path} />
}

function GuideTab({ rid, path }: { rid: string; path: string }) {
  const client = useQueryClient()
  const rapi = api.research(rid)
  const { data, error, refetch } = useQuery({ queryKey: qk.guide(rid, path), queryFn: () => rapi.guide(path), staleTime: 0 })
  const key = `${rid}/${path}`
  const [draft, setDraftState] = useState(() => drafts.get(key) ?? null)
  const [stale, setStale] = useState(false)
  const [busy, setBusy] = useState(false)
  const setDraft = (d: { text: string; base: string } | null) => { if (d) drafts.set(key, d); else drafts.delete(key); setDraftState(d) }
  const open = (d: GuideDoc) => { setDraft({ text: d.body, base: d.hash }); setStale(false) }
  if (error && !data) return <div className="ws-doc"><Empty center>{error.message}</Empty></div>
  if (!data) return <div className="ws-doc" />

  const run = async (job: () => Promise<GuideDoc>, done: (d: GuideDoc) => void) => {
    setBusy(true)
    try {
      const d = await job()
      client.setQueryData(qk.guide(rid, path), d)
      void client.invalidateQueries({ queryKey: qk.guides(rid) })
      void client.invalidateQueries({ queryKey: qk.repoFile(rid, path, true) })
      void client.invalidateQueries({ queryKey: qk.status(rid) })
      done(d)
    } catch (e) {
      if (e instanceof ConflictError && draft) setStale(true)
      else {
        if (e instanceof ConflictError) void refetch()
        const why = e instanceof Error ? e.message : String(e)
        flash(t(`저장하지 못했습니다 — ${why}`, `Could not save: ${why}`))
      }
    } finally { setBusy(false) }
  }
  const save = () => draft && run(() => rapi.saveGuide(path, draft.text, draft.base), () => { setDraft(null); flash(t('지침을 저장했습니다', 'Saved the guidance')) })
  const lock = (locked: boolean) => run(() => rapi.lockGuide(path, locked, data.hash), () => flash(locked ? t('지침을 잠갔습니다', 'Locked the guidance') : t('잠금을 풀었습니다', 'Unlocked the guidance')))
  const reload = async () => { const r = await refetch(); if (r.data) open(r.data) }

  return (
    <div className="ws-doc file-tab" data-ui="지침 파일 보기">
      <PaneHead ui="머리줄">
        <span className="crumb" title={path}>{t('규칙', 'Rules')} · <b>{path}</b></span>
        <span className="sp" />
        {draft ? <>
          <Button sm disabled={busy} onClick={() => { setDraft(null); setStale(false) }}>{t('취소', 'Cancel')}</Button>
          <Button sm primary disabled={busy || stale || !draft.text.trim() || draft.text === data.body} onClick={() => void save()}>{t('저장', 'Save')}</Button>
        </> : <>
          <Button sm onClick={() => { rapi.openRepoFile(path).catch((e: Error) => flash(e.message)) }}>{openAppLabel()}</Button>
          <label className="check" data-ui="지침 잠금" title={t('잠그면 풀기 전에는 앱에서 이 지침을 고치지 않습니다. 파일 머리말에 locked: true로 적습니다', 'When locked, the app does not edit this guidance until you unlock it. Written as locked: true in the front matter')}>
            <input type="checkbox" checked={data.locked} disabled={busy} onChange={(e) => void lock(e.target.checked)} />{t('잠그기', 'Lock')}</label>
          <IconButton data-ui="지침 고치기" disabled={busy || data.locked} title={data.locked ? t('잠긴 지침입니다. 잠금을 먼저 풀어 주세요', 'This guidance is locked. Unlock it first') : t('수정 — 파일의 원문을 고칩니다', 'Edit the source of this file')} aria-label={t('수정', 'Edit')} onClick={() => open(data)}>{Icon.pencil}</IconButton>
        </>}
      </PaneHead>
      <section className="pane" data-ui="본문">
        <div className="scroll">
          {draft ? <div className="page-body">
            {stale && <p className="cr-stale" data-ui="지침 바뀜">{t('그새 파일이 바뀌어 저장하지 않았습니다. 다시 읽으면 여기 쓴 글은 사라지니, 필요하면 먼저 복사하세요. ', 'Not saved: the file changed in the meantime. Reloading discards what you wrote here, so copy it first if you need it. ')}<TextButton onClick={() => void reload()}>{t('다시 읽기', 'Reload')}</TextButton></p>}
            <textarea className="tex-code cr-edit" data-ui="지침 원문" aria-label={t('지침 원문', 'Guidance source')} rows={Math.min(32, Math.max(12, draft.text.split('\n').length + 1))} value={draft.text} spellCheck={false} autoFocus onChange={(e) => setDraft({ ...draft, text: e.target.value })} />
          </div> : <RepoMarkdown rid={rid} path={path} text={data.body} />}
        </div>
      </section>
    </div>
  )
}
