// 저장소의 글 파일을 그 자리에서 고치는 상태. 파일 탭의 연필(RepoFileTab.tsx)과 크게 보기의 「수정」(FileViewer.tsx)이 함께 쓴다.
// 고칠 수 있는지는 서버가 정한다: 글과 함께 해시를 준 파일만이다 (서버 repoEdit.ts · appChatEdit.ts)
import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, ConflictError, type RepoFile } from './api'
import { flash, flashRestored } from './flash'
import { t } from './i18n'
import { qk } from './queries'
import { useRepoFile } from './repoPaths'
import { like } from './store'
import { textMergeFile } from './textMerge'
import { useMergeWindow } from './mergeOpen'
import { keptDrafts } from './unsent'

/** 저장하지 않은 글: 탭을 닫거나 다른 프로젝트에 다녀와도 남는다. was · base = 연 때의 파일 글과 해시 */
interface Draft { text: string; was: string; base: string }
const drafts = new Map<string, Draft>()
/** 그 가운데 고친 것: 이 브라우저에도 남아 앱을 다시 열어도 있다 */
const edited = keptDrafts<Draft>('file', like({ text: '', was: '', base: '' }))
if (typeof window !== 'undefined') window.addEventListener('beforeunload', (e) => { if (edited.changed) { e.preventDefault(); e.returnValue = '' } })

export function useFileEdit(rid: string, path: string) {
  const client = useQueryClient()
  const { data, error, refetch } = useRepoFile(rid, path, true)
  const key = `${rid}/${path}`
  const [draft, setState] = useState(() => drafts.get(key) ?? edited.get(key) ?? null)
  const now = useRef(draft)
  useEffect(() => { if (edited.takeRestored(key)) flashRestored() }, [key])
  /** 저장하지 못한 까닭. stale = 그새 파일이 바뀜 */
  const [failed, setFailed] = useState<{ why: string; stale?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  /** 파일을 새로 읽어 열 때마다 바뀐다 (편집기의 key) */
  const [round, setRound] = useState(0)
  const saving = useRef<Promise<void> | null>(null)
  const set = (d: Draft | null) => {
    now.current = d; setState(d)
    if (d) drafts.set(key, d); else drafts.delete(key)
    if (d && d.text !== d.was) edited.set(key, d); else edited.delete(key)
  }
  const isDirty = () => !!now.current && now.current.text !== now.current.was

  // 이 파일은 바깥에서 바뀌어도 알림이 없을 수 있어, 고치기 전에 다시 읽는다
  const start = async () => {
    setBusy(true)
    const { data: read, error: failedRead } = await refetch()
    setBusy(false)
    if (failedRead) { flash(failedRead.message); return }
    if (read?.text === undefined || read.hash === undefined) { flash(t('지금은 이 파일을 고칠 수 없습니다', 'This file cannot be edited now')); return }
    set({ text: read.text, was: read.text, base: read.hash }); setFailed(null); setRound((n) => n + 1)
  }
  const wrote = (saved: RepoFile) => {
    client.setQueryData<RepoFile>(qk.repoFile(rid, path, true), (old) => (old ? { ...old, text: saved.text, hash: saved.hash } : saved))
    void client.invalidateQueries({ queryKey: qk.repoTree(rid), exact: true })
    void client.invalidateQueries({ queryKey: qk.status(rid) })
  }
  const merging = failed?.stale && data ? textMergeFile({
    key: `file:${key}`, rid, path: data.path, title: data.path.split('/').at(-1) ?? data.path,
    draft: () => (isDirty() ? { base: now.current!.was, text: now.current!.text } : null), times: () => edited.timesOf(key),
    read: () => api.research(rid).repoFile(data.path, true).then((d) => {
      if (d.text === undefined || d.hash === undefined) throw new Error(t('지금은 이 파일을 고칠 수 없습니다', 'This file cannot be edited now'))
      return { text: d.text, hash: d.hash }
    }),
    write: async (text, hash) => { wrote(await api.research(rid).saveRepoFile(data.path, text, hash)); set(null); setFailed(null) },
  }) : undefined
  const openMerge = useMergeWindow(merging)
  const write = async (stay: boolean) => {
    const cur = now.current
    if (!cur || !data || failed?.stale || !isDirty()) return
    setBusy(true)
    try {
      const saved = await api.research(rid).saveRepoFile(data.path, cur.text, cur.base)
      wrote(saved)
      // 저장하는 동안 더 적은 글은 저장하지 않은 것으로 남긴다
      const text = now.current?.text ?? cur.text
      set((stay || text !== cur.text) && saved.hash !== undefined ? { text, was: cur.text, base: saved.hash } : null)
      setFailed(null)
      flash(t('파일을 저장했습니다', 'Saved the file'))
    } catch (e) {
      setFailed(e instanceof ConflictError ? { stale: true, why: '' } : { why: e instanceof Error ? e.message : String(e) })
    } finally { setBusy(false) }
  }
  return {
    data, error, draft, failed, busy, round, dirty: isDirty(), isDirty, start,
    /** 그새 파일이 바뀌었을 때만: 병합할 파일과, 그것을 병합 창으로 여는 함수 */
    merging, openMerge,
    change: (text: string) => { if (now.current) set({ ...now.current, text }) },
    /** stay = 저장한 뒤에도 고치는 상태로 둔다 */
    save: (stay = false) => (saving.current ??= write(stay).finally(() => { saving.current = null })),
    /** 진행 중인 저장이 끝나기를 기다린다 */
    settled: async () => { await saving.current },
    /** 고친 글을 묻지 않고 버린다 */
    drop: () => { set(null); setFailed(null) },
  }
}
