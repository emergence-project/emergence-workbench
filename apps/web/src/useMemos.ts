import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { ConflictError, memosApi, type Memo, type Memos } from './api'
import { askConfirm } from './askText'
import { flash } from './flash'
import { t } from './i18n'
import type { MoreItem } from './parts/MoreMenu'
import { qk } from './queries'
import { go } from './router'
import { obj } from './store'
import { keptDrafts } from './unsent'

/** 적던 글 (새 메모는 NEW_MEMO, 고치는 중인 메모는 그 id): 화면을 떠났다 와도 남고, 있는 동안 저절로 새로 고침을 미룬다 (unsent.ts). 홈 위젯과 메모 페이지가 함께 쓴다 */
interface MemoDraft { text: string; /** 고치기 시작한 때의 메모 글. 새 메모와 옛 초안에는 없다 */ from?: string }
export const memoDrafts = keptDrafts<MemoDraft>('memo', (v) => {
  if (typeof v === 'string') return { text: v }
  const o = obj(v)
  return typeof o?.text === 'string' ? { text: o.text, ...(typeof o.from === 'string' && { from: o.from }) } : undefined
})
export const NEW_MEMO = 'new'
/** from = 고치기 시작한 때의 글: 그사이 메모가 바뀐 것을 안다 */
export const keepMemoDraft = (key: string, text: string, from?: string) => {
  if (text.trim()) memoDrafts.set(key, { text, ...(from !== undefined && { from }) }); else memoDrafts.delete(key)
}
/** 고치는 사이 다른 곳(에이전트 · 다른 컴퓨터)에서 메모가 바뀌었나: 저장하면 그 글을 덮는다. 시작한 때를 모르는 옛 초안은 보지 않는다 */
export const memoMoved = (m: Pick<Memo, 'text'>, text: string, from: string | undefined): boolean => from !== undefined && from !== m.text && text !== m.text

/** 어디에도 속하지 않는 메모의 목록과 고치는 일. 홈 위젯(DayMemos)과 메모 페이지(MemoPage)가 같은 것을 쓴다 */
export function useMemos() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: qk.memos, queryFn: memosApi.list })
  const [busy, setBusy] = useState(false)

  /** 고치는 요청 하나: 성공하면 바뀐 목록을 두고 돌려주고, 그새 바뀌었으면 다시 받는다 */
  const run = async (work: () => Promise<Memos>): Promise<Memos | null> => {
    setBusy(true)
    try {
      const list = await work()
      qc.setQueryData(qk.memos, list)
      void qc.invalidateQueries({ queryKey: qk.days })
      return list
    } catch (e) {
      if (e instanceof ConflictError) { void q.refetch(); flash(t('그새 다른 곳에서 메모가 바뀌었습니다. 다시 읽었으니 한 번 더 해 주세요', 'The memo changed elsewhere in the meantime. It has been reloaded; please try again'), undefined, { error: true }) }
      else flash(e instanceof Error ? e.message : String(e), undefined, { error: true })
      return null
    } finally { setBusy(false) }
  }

  const add = (text: string) => run(() => memosApi.add(text))
  const edit = (m: Memo, text: string) => run(() => memosApi.edit(m.id, m.hash, { text }))
  /** 에이전트가 고치기 전의 글로 되돌린다. 그 글로 새로 고치는 것이라 알림에서 다시 돌릴 수 있다 */
  const undo = async (m: Memo) => {
    if (m.agent?.before === undefined) return
    const now = (await edit(m, m.agent.before))?.memos.find((x) => x.id === m.id)
    if (now) flash(t('수정 전 글로 되돌렸습니다', 'Restored the text before the edit'), { label: t('되돌리기 취소', 'Cancel undo'), run: () => void edit(now, m.text) })
  }
  const toggle =(m: Memo) => run(() => memosApi.edit(m.id, m.hash, { done: !m.done }))
  const move = (m: Memo) => run(async () => {
    const r = await memosApi.toFeedback(m.id, m.hash)
    void qc.invalidateQueries({ queryKey: qk.feedback })
    // 옮긴 메모는 목록에서 빠진다. 피드백 화면의 그 항목으로 가는 링크를 잠깐 보인다
    flash(t('피드백 제안으로 옮겼습니다', 'Moved to a feedback suggestion'), { label: t('피드백에서 보기', 'View in Feedback'), run: () => go({ page: 'feedback', key: r.key }) })
    return r.list
  })
  const remove = async (m: Memo) => {
    const ok = await askConfirm({
      title: t('이 메모를 삭제할까요?', 'Delete this memo?'),
      hint: t('이 메모만 지우고 되돌릴 수 없습니다. 다른 메모와 피드백은 그대로 남습니다. 지우기 전의 글은 개인 저장소의 git 이력에만 남습니다.', 'Only this memo is deleted, and this cannot be undone. Other memos and feedback stay. The text stays only in the git history of your personal repository.'),
      ok: t('삭제', 'Delete'),
    })
    return ok ? run(() => memosApi.remove(m.id, m.hash)) : null
  }

  /** ⋯ 메뉴. onEdit = 수정을 여는 것(여는 자리가 화면마다 다르다), onGone = 옮기거나 지워 목록에서 빠진 뒤 */
  const items = (m: Memo, onEdit: () => void, onGone?: () => void): MoreItem[] => {
    const gone = (list: Memos | null) => { if (list) { memoDrafts.delete(m.id); onGone?.() } }
    return [
      { label: t('수정', 'Edit'), ui: '메모 수정', onClick: onEdit },
      { label: t('피드백 제안으로 옮기기', 'Move to a feedback suggestion'), ui: '피드백 제안으로 옮기기', onClick: () => void move(m).then(gone) },
      { label: m.done ? t('다시 열기', 'Reopen') : t('끝냄', 'Mark done'), ui: m.done ? '메모 다시 열기' : '메모 끝냄', onClick: () => void toggle(m) },
      { label: t('삭제', 'Delete'), ui: '메모 삭제', danger: true, divider: true, onClick: () => void remove(m).then(gone) },
    ]
  }

  return { data: q.data, error: q.error, busy, add, edit, undo, toggle, items }
}
