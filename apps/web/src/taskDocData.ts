import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { TaskMarks } from '@rw/core/contract/tasks'
import { ConflictError, tasksApi, type Task, type TaskScan } from './api'
import { t } from './i18n'
import { qk } from './queries'
import { like } from './store'
import { keptDrafts, useUnsent } from './unsent'

/** 작업 문서(TaskDoc.tsx)의 자료: 지문 비교 · 실행 기록 · 고친 작업을 화면에 넣기 · 고치는 절 · 주장 문장의 초안 (명세 107 · 156) */

/**
 * 지문 비교. 화면을 열 때마다 다시 견준다(근거 파일은 작업 파일과 따로 바뀐다).
 * current = 화면이 보는 작업 파일과 같은 판을 본 비교만. 판정에 싣는 지문(seen)은 사용자가 본 글의 것이어야 한다
 */
export function useTaskMarks(rid: string, task: Task | undefined) {
  const hash = task?.hash ?? ''
  const q = useQuery({ queryKey: qk.taskMarks(rid, task?.id ?? '', hash), queryFn: () => tasksApi(rid).marks(task?.id ?? ''), enabled: !!task?.v2, refetchOnMount: 'always' })
  const current: TaskMarks | undefined = q.data?.hash === hash ? q.data : undefined
  return { marks: current, checking: q.isFetching, error: q.error?.message ?? null, refetch: q.refetch }
}

/** 이 작업의 주장이 든 노트들: 노트 본문의 출처 링크에서 서버가 센다 (명세 109) */
export const useClaimNotesQuery = (rid: string, id: string) =>
  useQuery({ queryKey: qk.claimNotes(rid, id), queryFn: () => tasksApi(rid).notes(id), refetchOnMount: 'always' })
export const useClaimNotes = (rid: string, id: string) => useClaimNotesQuery(rid, id).data

export const useTaskRuns = (rid: string, id: string, enabled = true) =>
  useQuery({ queryKey: qk.taskRuns(rid, id), queryFn: () => tasksApi(rid).runs(id), enabled })

/** 시도 기록 (명세 180) */
export const useTaskAttempts = (rid: string, id: string) =>
  useQuery({ queryKey: qk.taskAttempts(rid, id), queryFn: () => tasksApi(rid).attempts(id) })

/** 서버가 돌려준 고친 작업을 바로 보이고, 목록 · 지문 · 실행 기록을 다시 받는다 */
export function useApplyTask(rid: string) {
  const client = useQueryClient()
  return (task?: Task) => {
    if (task) client.setQueryData<TaskScan>(qk.tasks(rid), (old) => old && { ...old, tasks: old.tasks.map((x) => (x.id === task.id ? task : x)) })
    return client.invalidateQueries({ queryKey: qk.tasks(rid) })
  }
}

/** 고치는 글의 초안: 적기 시작한 때의 판(base)을 함께 쥔다. 저장할 때 그 판과 견주어, 그사이 바뀐 글을 덮어쓰지 않는다 */
interface ZoneDraft { text: string; base: string }
const drafts = keptDrafts<ZoneDraft>('task-zone', like({ text: '', base: '' }))

/** 절 하나나 주장의 문장을 고치고 저장한다. base = 저장할 때 견줄 것: 1 · 5절은 읽은 reportHash, 2–4절과 주장은 그 글. 저장하지 못하면 적은 글을 그대로 두고 까닭을 낸다 */
export function useZone(key: string, saved: string, base: string, save: (text: string, base: string, approve: boolean) => Promise<unknown>, reload: () => unknown) {
  const [draft, setDraft] = useState<ZoneDraft | undefined>(() => drafts.get(key))
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState<{ text: string; conflict: boolean } | null>(null)
  const keep = (d: ZoneDraft | undefined) => { if (d) drafts.set(key, d); else drafts.delete(key); setDraft(d) }
  useEffect(() => { setDraft(drafts.get(key)) }, [key])
  useUnsent(busy)
  return {
    text: draft?.text ?? saved, dirty: draft !== undefined && draft.text !== saved, open: draft !== undefined, busy, fail,
    /** first: 처음에 넣어 둘 글 (완료 조건의 제목) */
    start: (first?: string) => keep(draft ?? { text: first ?? saved, base }),
    write: (text: string) => keep({ text, base: draft?.base ?? base }),
    cancel: () => { keep(undefined); setFail(null) },
    /** over: 그사이 바뀐 글을 본 뒤에 사용자가 덮어쓰기를 골랐다. approve: 저장하고 승인 (1절) */
    save: async ({ over = false, approve = false } = {}): Promise<boolean> => {
      if (!draft || busy) return false
      setBusy(true); setFail(null)
      try {
        await save(draft.text, over ? base : draft.base, approve)
        // 저장하는 사이 더 적은 글은 지우지 않는다
        const now = drafts.get(key)
        if (!now || now.text === draft.text) keep(undefined)
        return true
      } catch (e) {
        const conflict = e instanceof ConflictError
        if (conflict) await reload()
        setFail({ conflict, text: conflict ? t('적는 사이 이 글이 바뀌어 저장하지 않았습니다. 적은 글은 그대로 있습니다.', 'This text changed while you were writing, so it was not saved. Your text is still here.') : e instanceof Error ? e.message : String(e) })
        return false
      } finally { setBusy(false) }
    },
  }
}
export type Zone = ReturnType<typeof useZone>
