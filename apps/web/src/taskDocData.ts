import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { TaskMarks, Verdict } from '@rw/core/contract/tasks'
import { ConflictError, tasksApi, type Task, type TaskScan } from './api'
import { t } from './i18n'
import { qk } from './queries'
import { draftMap, useUnsent } from './unsent'

/** 작업 문서(TaskDoc.tsx)의 자료: 지문 비교 · 실행 기록 · 고친 작업을 화면에 넣기 · 사용자 구역(1 · 5절)의 초안 (명세 107) */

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

export const useTaskRuns = (rid: string, id: string, enabled = true) =>
  useQuery({ queryKey: qk.taskRuns(rid, id), queryFn: () => tasksApi(rid).runs(id), enabled })

/** 서버가 돌려준 고친 작업을 바로 보이고, 목록 · 지문 · 실행 기록을 다시 받는다 */
export function useApplyTask(rid: string) {
  const client = useQueryClient()
  return (task?: Task) => {
    if (task) client.setQueryData<TaskScan>(qk.tasks(rid), (old) => old && { ...old, tasks: old.tasks.map((x) => (x.id === task.id ? task : x)) })
    return client.invalidateQueries({ queryKey: qk.tasks(rid) })
  }
}

/** 주장의 판정 하나를 보낸다. 작업 문서와 기계 검증 칸이 함께 쓴다. say = 결과 한 줄을 알리는 곳 */
export function useVerdict(rid: string, id: string, say: (m: string) => void) {
  const apply = useApplyTask(rid)
  const failed = async (e: unknown) => {
    await apply()
    say(e instanceof ConflictError ? t('읽은 뒤 바뀌어 적지 않았습니다. 새 내용을 보고 다시 하세요', 'Not saved: it changed after you read it. Look at the new content and try again') : e instanceof Error ? e.message : String(e))
    return false
  }
  const verdict = async (claim: string, v: Verdict, reason: string | undefined, seen: string) => {
    try {
      const r = await tasksApi(rid).verdict(id, claim, { verdict: v, seen, ...(reason ? { reason } : {}) })
      void apply(r.task)
      say(v === 'approve' ? t(`${claim} 승인했습니다`, `${claim} approved`) : v === 'pause' ? t(`${claim} 멈춤으로 두었습니다`, `${claim} paused`) : v === 'discard' ? t(`${claim} 폐기했습니다. 주장은 지우지 않고 남깁니다`, `${claim} dropped. The claim itself stays`)
        : r.delivery === 'waiting' ? t(`${claim} 의견을 저장했습니다. 모아서 맡은 대화에 보냅니다`, `Comment on ${claim} saved. It goes to the conversation with the others`) : t(`${claim} 의견을 저장했습니다. 받을 대화가 없어 전달하지 못했습니다`, `Comment on ${claim} saved but not delivered: there is no conversation to receive it`))
      return true
    } catch (e) { return failed(e) }
  }
  return { failed, verdict }
}

/** 사용자 구역의 초안: 적기 시작한 때의 판(base)을 함께 쥔다. 저장할 때 그 판과 견주어, 그사이 바뀐 글을 덮어쓰지 않는다 */
interface ZoneDraft { text: string; base: string }
const drafts = draftMap<ZoneDraft>()

/** 1절 · 5절 글 하나를 고치고 저장한다. 저장하지 못하면 적은 글을 그대로 두고 까닭을 낸다 */
export function useZone(key: string, saved: string, base: string, save: (text: string, base: string) => Promise<unknown>, reload: () => unknown) {
  const [draft, setDraft] = useState<ZoneDraft | undefined>(() => drafts.get(key))
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState<{ text: string; conflict: boolean } | null>(null)
  const keep = (d: ZoneDraft | undefined) => { if (d) drafts.set(key, d); else drafts.delete(key); setDraft(d) }
  useEffect(() => { setDraft(drafts.get(key)) }, [key])
  useUnsent(busy)
  return {
    text: draft?.text ?? saved, dirty: draft !== undefined && draft.text !== saved, open: draft !== undefined, busy, fail,
    start: () => keep(draft ?? { text: saved, base }),
    write: (text: string) => keep({ text, base: draft?.base ?? base }),
    cancel: () => { keep(undefined); setFail(null) },
    /** over: 그사이 바뀐 글을 본 뒤에 사용자가 덮어쓰기를 골랐다 */
    save: async (over = false): Promise<boolean> => {
      if (!draft || busy) return false
      setBusy(true); setFail(null)
      try {
        await save(draft.text, over ? base : draft.base)
        // 저장하는 사이 더 적은 글은 지우지 않는다
        const now = drafts.get(key)
        if (!now || now.text === draft.text) keep(undefined)
        return true
      } catch (e) {
        const conflict = e instanceof ConflictError
        if (conflict) await reload()
        setFail({ conflict, text: conflict ? t('적는 사이 이 절이 바뀌어 저장하지 않았습니다. 적은 글은 그대로 있습니다.', 'This section changed while you were writing, so it was not saved. Your text is still here.') : e instanceof Error ? e.message : String(e) })
        return false
      } finally { setBusy(false) }
    },
  }
}
export type Zone = ReturnType<typeof useZone>
