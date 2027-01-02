import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ConflictError } from './api'
import type { GuideDoc } from './api'
import { useDocFolderActions } from './docFolderActions'
import { flash } from './flash'
import { keepTitles } from './operatingDocs'
import { Icon } from './icons'
import { openAppLabel, t } from './i18n'
import { Button, IconButton, TextButton } from './parts/Button'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { useScreenBar } from './phone/screen'
import { usePhone } from './phoneLayout'
import { Empty } from './parts/Empty'
import { PaneHead } from './parts/PageHead'
import { Tag } from './parts/Tag'
import { qk } from './queries'
import { RepoFileTab, RepoMarkdown } from './RepoFileTab'
import { go, type Route } from './router'
import { useMergeWindow } from './mergeOpen'
import { ConflictBanner } from './parts/ConflictBanner'
import { textMergeFile } from './textMerge'

/**
 * 프로젝트의 지침 파일 (명세 126): 맨 위 AGENTS.md · CLAUDE.md와 workbench/rules/의 규칙.
 * 「규칙과 운영」의 왼쪽 단(RulesAndOps.tsx)과 가운데 탭(읽기 · 연필로 고치기 · 잠그기)이 같은 목록을 읽는다.
 * 고치기와 잠금은 사용자만 한다(서버가 에이전트의 요청을 거절한다). 공통 규칙은 설정 › 에이전트 › 공통 규칙에서 고친다.
 */

/** 규칙의 제목은 탭 이름과 상단바도 쓴다. AGENTS.md · CLAUDE.md는 파일 이름으로 부른다 */
const readGuides = async (rid: string) => { const got = await api.research(rid).guides(); keepTitles(got.files.filter((f) => RULE_FILE.test(f.file))); return got }

/** AGENTS.md는 파일 알림이 없어 화면을 열 때마다 다시 받는다. 받는 동안은 앞의 것을 보인다 */
export const useGuides = (rid: string, enabled = true) => useQuery({ queryKey: qk.guides(rid), enabled, queryFn: () => readGuides(rid), staleTime: 0 })

/** 지금 화면이 지침 파일 탭인가: 왼쪽 목록의 「규칙과 운영」 줄을 켠다 */
export const isGuideRoute = (r: Route): boolean => r.page === 'file' && /^(AGENTS|CLAUDE)\.md$|^workbench\/rules\/(?:[^/]+\/)?[^/]+\.md$/.test(r.path)

/** workbench/rules/의 규칙: 잡힌 말은 폴더 이름 */
const RULE_FILE = /^workbench\/rules\/(?:([^/]+)\/)?[^/]+\.md$/
export const LockedTag = () => <Tag title={t('사용자가 잠근 지침입니다. 잠금을 풀기 전에는 앱에서 고치지 않습니다', 'You locked this guidance. The app does not edit it until you unlock it')}>{t('잠김', 'Locked')}</Tag>

/** was · base = 연 때의 글과 해시 */
interface Draft { text: string; was: string; base: string }
/** 저장하지 않은 글: 탭을 닫거나 다른 프로젝트에 다녀와도 남는다 (앱을 새로 고치면 사라진다) */
const drafts = new Map<string, Draft>()

/** 파일 탭: 지침 파일이면 잠글 수 있는 지침 탭, 아니면 저장소 파일 탭 */
export function FileTab({ rid, path }: { rid: string; path: string }) {
  const maybe = isGuideRoute({ page: 'file', rid, path })
  const guides = useQuery({ queryKey: qk.guides(rid), queryFn: () => readGuides(rid), staleTime: 0, enabled: maybe })
  if (maybe && guides.isLoading) return <div className="ws-doc" />
  return maybe && guides.data?.files.some((f) => f.file === path) ? <GuideTab rid={rid} path={path} /> : <RepoFileTab key={`${rid}/${path}`} rid={rid} path={path} />
}

function GuideTab({ rid, path }: { rid: string; path: string }) {
  const client = useQueryClient()
  const rapi = api.research(rid)
  const { data, error, refetch } = useQuery({ queryKey: qk.guide(rid, path), queryFn: () => rapi.guide(path), staleTime: 0 })
  const key = `${rid}/${path}`
  const act = useDocFolderActions(rid), title = useGuides(rid).data?.files.find((f) => f.file === path)?.title ?? path
  const where = { file: path, title, folder: RULE_FILE.exec(path)?.[1] ?? null }
  const [draft, setDraftState] = useState(() => drafts.get(key) ?? null)
  const [stale, setStale] = useState(false)
  const [busy, setBusy] = useState(false)
  const setDraft = (d: Draft | null) => { if (d) drafts.set(key, d); else drafts.delete(key); setDraftState(d) }
  const open = (d: GuideDoc) => { setDraft({ text: d.body, was: d.body, base: d.hash }); setStale(false) }
  const wrote = (d: GuideDoc) => {
    client.setQueryData(qk.guide(rid, path), d)
    void client.invalidateQueries({ queryKey: qk.guides(rid) })
    void client.invalidateQueries({ queryKey: qk.repoFile(rid, path, true) })
    void client.invalidateQueries({ queryKey: qk.status(rid) })
  }
  const merge = useMergeWindow(stale && draft ? textMergeFile({
    key: `guide:${key}`, rid, path, title, draft: () => { const d = drafts.get(key); return d ? { base: d.was, text: d.text } : null },
    read: () => rapi.guide(path).then((d) => ({ text: d.body, hash: d.hash })),
    write: async (text, hash) => { wrote(await rapi.saveGuide(path, text, hash)); setDraft(null); setStale(false) },
  }) : undefined)
  const phone = usePhone()
  const lockedTip = t('잠긴 지침입니다. 잠금을 먼저 풀어 주세요', 'This guidance is locked. Unlock it first')
  const menu: MoreItem[] = data && RULE_FILE.test(path) ? [
    { label: t('운영 문서로 옮기기', 'Move to operating documents'), ui: '운영 문서로 옮기기', disabled: data.locked, tip: data.locked ? lockedTip : t('옮기면 에이전트가 승인 없이 고칩니다', 'After the move agents edit it without approval'), onClick: () => void act.switchDoc(where, 'operations') },
    { label: t('삭제', 'Delete'), ui: '지침 지우기', danger: true, disabled: data.locked, tip: t('15일 보관 뒤 지웁니다', 'Kept for 15 days, then deleted'), onClick: () => void act.removeDoc(path, where.title) },
  ] : []
  // 폰: 둘째 머리줄 대신 폰 머리줄의 ⋯에 모은다 (phone/screen.ts). 맥 앱으로 여는 단추는 폰에서 쓸 일이 없어 뺀다
  useScreenBar(phone && data && !draft ? { items: [
    { label: t('수정', 'Edit'), ui: '지침 고치기', disabled: busy || data.locked, tip: data.locked ? lockedTip : undefined, onClick: () => open(data) },
    { label: data.locked ? t('잠금 풀기', 'Unlock') : t('잠그기', 'Lock'), ui: '지침 잠금', disabled: busy, onClick: () => void lock(!data.locked) },
    ...menu,
  ] } : null)
  if (error && !data) return <div className="ws-doc"><Empty center>{error.message}</Empty></div>
  if (!data) return <div className="ws-doc" />

  async function run(job: () => Promise<GuideDoc>, done: (d: GuideDoc) => void) {
    setBusy(true)
    try {
      const d = await job()
      wrote(d)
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
  function lock(locked: boolean) { return data && run(() => rapi.lockGuide(path, locked, data.hash), () => flash(locked ? t('지침을 잠갔습니다', 'Locked the guidance') : t('잠금을 풀었습니다', 'Unlocked the guidance'))) }
  const reload = async () => { const r = await refetch(); if (r.data) open(r.data) }

  return (
    <div className="ws-doc file-tab" data-ui="지침 파일 보기">
      {(!phone || draft) && <PaneHead ui="머리줄">
        <span className="crumb" title={path}>{t('규칙과 운영', 'Rules and operations')} · <b>{RULE_FILE.test(path) ? title : path}</b></span>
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
        {!draft && menu.length > 0 && <MoreMenu ui="지침 메뉴" items={menu} />}
      </PaneHead>}
      <section className="pane" data-ui="본문">
        <div className="scroll">
          {draft ? <div className="page-body">
            {stale && <ConflictBanner ui="지침 바뀜" c={{ merge, text: () => draft.text, reload: () => void reload() }} />}
            <textarea className="tex-code cr-edit" data-ui="지침 원문" aria-label={t('지침 원문', 'Guidance source')} rows={Math.min(32, Math.max(12, draft.text.split('\n').length + 1))} value={draft.text} spellCheck={false} autoFocus onChange={(e) => setDraft({ ...draft, text: e.target.value })} />
          </div> : <RepoMarkdown rid={rid} path={path} text={data.body} />}
        </div>
      </section>
    </div>
  )
}
