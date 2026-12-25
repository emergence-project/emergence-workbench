import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { ConflictError, memosApi, type Memo, type Memos } from './api'
import { askConfirm } from './askText'
import { flash } from './flash'
import { monthDay } from './format'
import { t } from './i18n'
import { Icon } from './icons'
import { ListArea } from './parts/ListArea'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { qk } from './queries'
import { go } from './router'
import { draftMap } from './unsent'
import { Empty } from './parts/Empty'
import { Tag } from './parts/Tag'
import { Button } from './parts/Button'
import { MoreToggle, useClip } from './parts/WidgetGrid'

/**
 * 홈 「한 일 달력」 아래의 메모 (12/1 사용자 결정 「어디에도 속하지 않는 메모 한 목록」). 프로젝트에 속한 메모는 그 프로젝트의 기록에 있으니,
 * 여기는 어디에도 속하지 않는 잡다한 앱 메모만 둔다. 서버는 피드백 폴더 안 memos/에 적어 개인 저장소로 맥 사이에 함께 보인다(looseMemos.ts).
 * 입력란은 평소 닫혀 있고 「메모 적기」를 눌러야 열린다. 줄의 ⋯ 안에 수정 · 피드백 제안으로 옮기기 · 끝냄 · 삭제.
 * 끝낸 메모는 아래 접힌 「끝냄 n」에 모인다(목록 규칙: 묶음 없이 하나, 완료는 접힘). 피드백 폴더가 없는 앱에서는 보이지 않는다.
 */

/** 적던 글 (새 메모는 'new', 고치는 중인 메모는 그 id): 홈을 떠났다 와도 남고, 있는 동안 저절로 새로 고침을 미룬다 (unsent.ts) */
const drafts = draftMap<string>()
const NEW = 'new'
const keep = (key: string, text: string) => { if (text.trim()) drafts.set(key, text); else drafts.delete(key) }

export function DayMemos() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: qk.memos, queryFn: memosApi.list })
  const [writing, setWriting] = useState(() => drafts.has(NEW))
  const [text, setText] = useState(() => drafts.get(NEW) ?? '')
  const [editing, setEditing] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const [busy, setBusy] = useState(false)
  // 칸보다 길면 들어가는 메모만, 나머지는 머리줄 「메모 n개 더 보기」로 편다 (12/6 「더 보기로 통일」). 끝낸 메모 줄은 숨기기만.
  // 접힌 「끝냄 n」 안의 줄은 칸 밖에 자리가 잡혀도 세지 않는다: 숨긴 메모가 없는데 「1개 더 보기」가 떴다 (12/26)
  const fit = useClip('.memo-rows:not(.memo-done > ul) > li, .memo-done[open] > .memo-rows > li', '.memo-done > summary')
  const data = q.data
  if (!data?.on) return null

  const put = (list: Memos) => qc.setQueryData(qk.memos, list)
  /** 고치는 요청 하나: 성공하면 목록을 바꾸고, 그새 바뀌었으면 다시 받는다 */
  const run = async (work: () => Promise<Memos | void>): Promise<boolean> => {
    setBusy(true)
    try {
      const list = await work()
      if (list) put(list)
      void qc.invalidateQueries({ queryKey: qk.days })
      return true
    } catch (e) {
      if (e instanceof ConflictError) { void q.refetch(); flash(t('그새 다른 곳에서 메모가 바뀌었습니다. 다시 읽었으니 한 번 더 해 주세요', 'The memo changed elsewhere in the meantime. It has been reloaded; please try again'), undefined, { error: true }) }
      else flash(e instanceof Error ? e.message : String(e), undefined, { error: true })
      return false
    } finally { setBusy(false) }
  }

  const write = (v: string) => { setText(v); keep(NEW, v) }
  const close = () => { setWriting(false); write('') }
  const save = async () => {
    if (!text.trim() || busy) return
    if (await run(() => memosApi.add(text))) close()
  }

  const startEdit = (m: Memo) => { setEditing(m.id); setEditText(drafts.get(m.id) ?? m.text) }
  const writeEdit = (id: string, v: string) => { setEditText(v); keep(id, v) }
  const stopEdit = (id: string) => { setEditing(null); drafts.delete(id) }
  const saveEdit = async (m: Memo) => {
    if (!editText.trim() || busy) return
    if (await run(() => memosApi.edit(m.id, m.hash, { text: editText }))) stopEdit(m.id)
  }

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
    if (ok) await run(() => memosApi.remove(m.id, m.hash))
  }

  const items = (m: Memo): MoreItem[] => [
    { label: t('수정', 'Edit'), ui: '메모 수정', onClick: () => startEdit(m) },
    { label: t('피드백 제안으로 옮기기', 'Move to a feedback suggestion'), ui: '피드백 제안으로 옮기기', onClick: () => void move(m) },
    { label: m.done ? t('다시 열기', 'Reopen') : t('끝냄', 'Mark done'), ui: m.done ? '메모 다시 열기' : '메모 끝냄', onClick: () => void run(() => memosApi.edit(m.id, m.hash, { done: !m.done })) },
    { label: t('삭제', 'Delete'), ui: '메모 삭제', danger: true, divider: true, onClick: () => void remove(m) },
  ]

  const row = (m: Memo) => editing === m.id
    ? <li key={m.id} id={`memo-${m.id}`} className="memo-edit">
      <ListArea rows={3} aria-label={t('메모 수정', 'Edit memo')} value={editText} disabled={busy} autoFocus
        onText={(v) => writeEdit(m.id, v)} onSend={() => void saveEdit(m)} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); stopEdit(m.id) } }} />
      <div className="memo-actions"><span className="sp" />
        <Button sm disabled={busy} onClick={() => stopEdit(m.id)}>{t('취소', 'Cancel')}</Button>
        <Button primary sm disabled={busy || !editText.trim()} onClick={() => void saveEdit(m)}>{t('저장', 'Save')}</Button>
      </div>
    </li>
    : <li key={m.id} id={`memo-${m.id}`} className={`memo-row${m.done ? ' done' : ''}`} data-ui="메모 줄">
      <span className="day-memo-text" title={m.text}>{m.text}</span>
      <span className="day-time" title={`${m.date} ${m.time}`}>{monthDay(m.date)}</span>
      <MoreMenu small items={items(m)} tip={t('메모 메뉴', 'Memo menu')} ui="메모 메뉴" disabled={busy} />
    </li>

  const open = data.memos.filter((m) => !m.done)
  const done = data.memos.filter((m) => m.done)
  return (
    <div className="day-list day-memos" data-ui="달력 메모">
      <h3 className="day-list-h">{t('메모', 'Memos')}<Tag>{open.length}</Tag><span className="sp" />
        <MoreToggle more={fit.more} cut={fit.cut} open={fit.open} noun={t('메모', 'memos')} ui="메모 더 보기" onToggle={fit.toggle} />
        {!writing && <Button sm data-ui="메모 적기" onClick={() => setWriting(true)}>{Icon.plus}{t('메모 적기', 'Write a memo')}</Button>}
      </h3>
      {/* 머리줄 아래만 자르고, 펴면 그 아래만 내린다 (12/6) */}
      <div ref={fit.ref} className={`day-memos-body ${fit.cls}`}>
      {writing && <div className="memo-edit memo-new">
        {/* 안내는 입력란 안 한 곳에만 (12/12 22:43 피드백: 아래 줄 안내가 끊긴 말이고, 좁은 위젯에서 저장 단추를 다음 줄로 밀었다) */}
        <ListArea rows={3} aria-label={t('메모 입력란', 'Memo input')} placeholder={t('프로젝트에 속하지 않는 메모를 적습니다. 프로젝트 메모는 그 프로젝트의 기록에 남깁니다.', "Write a memo that belongs to no project. Leave project memos in that project's records.")} value={text} disabled={busy} autoFocus
          onText={write} onSend={() => void save()} onKeyDown={(e) => { if (e.key === 'Escape' && !text.trim()) { e.preventDefault(); close() } }} />
        <div className="memo-actions">
          <span className="sp" />
          <Button sm disabled={busy} onClick={close}>{t('취소', 'Cancel')}</Button>
          <Button primary sm className="tip-end" data-tip={t('저장 (⌘↵)', 'Save (⌘↵)')} disabled={busy || !text.trim()} onClick={() => void save()}>{t('저장', 'Save')}</Button>
        </div>
      </div>}
      {open.length === 0 && !writing && <Empty>{t('메모가 없습니다.', 'No memos.')}</Empty>}
      {open.length > 0 && <ul className="day-rows memo-rows">{open.map(row)}</ul>}
      {done.length > 0 && <details className="memo-done" data-ui="끝낸 메모">
        <summary>{t(`끝냄 ${done.length}`, `Done ${done.length}`)}</summary>
        <ul className="day-rows memo-rows">{done.map(row)}</ul>
      </details>}
      </div>
    </div>
  )
}
