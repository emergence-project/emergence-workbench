import { useState } from 'react'
import type { Memo } from './api'
import { monthDay } from './format'
import { t } from './i18n'
import { Icon } from './icons'
import { memoByAgent, MemoMoved, memoSave } from './memoParts'
import { MoveMemo } from './MoveMemo'
import { VoiceArea } from './parts/VoiceArea'
import { MoreMenu } from './parts/MoreMenu'
import { go } from './router'
import { Empty } from './parts/Empty'
import { Button, IconButton } from './parts/Button'
import { WidgetBox } from './parts/WidgetBox'
import { MoreToggle, useClip } from './parts/WidgetGrid'
import { keepMemoDraft, memoDrafts, memoMoved, NEW_MEMO, useMemos } from './useMemos'

/**
 * 홈 「한 일 달력」 아래의 메모 (12/1 사용자 결정 「어디에도 속하지 않는 메모 한 목록」). 프로젝트에 속한 메모는 그 프로젝트의 기록에 있으니,
 * 여기는 어디에도 속하지 않는 잡다한 앱 메모만 둔다. 서버는 피드백 폴더 안 memos/에 적어 개인 저장소로 맥 사이에 함께 보인다(looseMemos.ts).
 * 입력란은 평소 닫혀 있고 머리줄 ＋(메모 적기)를 눌러야 열린다. 제목을 누르면 메모 페이지. 메모를 누르면 메모 페이지(MemoPage.tsx, 12/26)에서 크게 읽고 고친다. 줄의 ⋯ 안에 수정 · 옮기기… · 끝냄 · 삭제.
 * 끝낸 메모는 아래 접힌 「끝냄 n」에 모인다(목록 규칙: 묶음 없이 하나, 완료는 접힘). 피드백 폴더가 없는 앱에서는 보이지 않는다.
 */
export function DayMemos() {
  const memos = useMemos(), { data, busy, add, edit, items } = memos
  const [writing, setWriting] = useState(() => memoDrafts.has(NEW_MEMO))
  const [text, setText] = useState(() => memoDrafts.get(NEW_MEMO)?.text ?? '')
  const [editing, setEditing] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const [editFrom, setEditFrom] = useState<string>()
  // 칸보다 길면 들어가는 메모만, 나머지는 머리줄 「메모 n개 더 보기」로 편다 (12/6 「더 보기로 통일」). 끝낸 메모 줄은 숨기기만.
  // 접힌 「끝냄 n」 안의 줄은 칸 밖에 자리가 잡혀도 세지 않는다: 숨긴 메모가 없는데 「1개 더 보기」가 떴다 (12/26)
  const fit = useClip('.memo-rows:not(.memo-done > ul) > li, .memo-done[open] > .memo-rows > li', '.memo-done > summary')
  if (!data?.on) return null

  const write = (v: string) => { setText(v); keepMemoDraft(NEW_MEMO, v) }
  const close = () => { setWriting(false); write('') }
  const save = async () => {
    if (!text.trim() || busy) return
    if (await add(text)) close()
  }

  const startEdit = (m: Memo) => { const kept = memoDrafts.get(m.id); setEditing(m.id); setEditText(kept?.text ?? m.text); setEditFrom(kept ? kept.from : m.text) }
  const writeEdit = (m: Memo, v: string) => { setEditText(v); keepMemoDraft(m.id, v, editFrom) }
  const stopEdit = (id: string) => { setEditing(null); memoDrafts.delete(id) }
  const saveEdit = async (m: Memo) => {
    if (!editText.trim() || busy) return
    if (await edit(m, editText)) stopEdit(m.id)
  }

  const row = (m: Memo) => editing === m.id
    ? <li key={m.id} className="memo-edit">
      <VoiceArea rows={3} aria-label={t('메모 수정', 'Edit memo')} value={editText} disabled={busy} autoFocus
        onText={(v) => writeEdit(m, v)} onSend={() => { if (!memoMoved(m, editText, editFrom)) void saveEdit(m) }} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); stopEdit(m.id) } }}
        row={(mic) => <>
          {memoMoved(m, editText, editFrom) && <MemoMoved now={m.text} />}
          <div className="memo-actions"><span className="sp" />{mic}
            <Button sm disabled={busy} onClick={() => stopEdit(m.id)}>{t('취소', 'Cancel')}</Button>
            <Button primary sm disabled={busy || !editText.trim()} onClick={() => void saveEdit(m)}>{memoSave(memoMoved(m, editText, editFrom))}</Button>
          </div>
        </>} />
    </li>
    : <li key={m.id} className={`memo-row${m.done ? ' done' : ''}`} data-ui="메모 줄">
      <button className="memo-open" data-ui="메모 열기" title={m.text} onClick={() => go({ page: 'memos', id: m.id })}><span className="day-memo-text">{m.text}</span>{m.agent && <span className="memo-by" data-ui="에이전트가 고친 메모">{memoByAgent(m)}</span>}</button>
      <span className="day-time" title={`${m.date} ${m.time}`}>{monthDay(m.date)}</span>
      <MoreMenu small items={items(m, () => startEdit(m))} tip={t('메모 메뉴', 'Memo menu')} ui="메모 메뉴" disabled={busy} />
    </li>

  const open = data.memos.filter((m) => !m.done)
  const done = data.memos.filter((m) => m.done)
  return (
    <WidgetBox className="day-memos" ui="달력 메모" title={t('달력 메모', 'Memos')} note={open.length > 0 ? open.length : undefined}
      onOpen={() => go({ page: 'memos' })} openTip={t('메모 페이지에서 크게 보기', 'Open the memos page')}
      more={<MoreToggle more={fit.more} cut={fit.cut} open={fit.open} ui="메모 더 보기" onToggle={fit.toggle} />}
      actions={<IconButton className="tip-end" data-ui="메모 적기" data-tip={t('메모 적기', 'Write a memo')} aria-label={t('메모 적기', 'Write a memo')} disabled={writing} onClick={() => setWriting(true)}>{Icon.plus}</IconButton>}>
      {/* 머리줄 아래만 자르고, 펴면 그 아래만 내린다 (12/6) */}
      <div ref={fit.ref} className={`day-memos-body ${fit.cls}`}>
      {writing && <div className="memo-edit memo-new">
        {/* 안내는 입력란 안 한 곳에만 (12/12 22:43 피드백: 아래 줄 안내가 끊긴 말이고, 좁은 위젯에서 저장 단추를 다음 줄로 밀었다) */}
        <VoiceArea rows={3} aria-label={t('메모 입력란', 'Memo input')} placeholder={t('프로젝트에 속하지 않는 메모를 적습니다. 프로젝트 메모는 그 프로젝트의 기록에 남깁니다.', "Write a memo that belongs to no project. Leave project memos in that project's records.")} value={text} disabled={busy} autoFocus
          onText={write} onSend={() => void save()} onKeyDown={(e) => { if (e.key === 'Escape' && !text.trim()) { e.preventDefault(); close() } }}
          row={(mic) => <div className="memo-actions">
            <span className="sp" />{mic}
            <Button sm disabled={busy} onClick={close}>{t('취소', 'Cancel')}</Button>
            <Button primary sm className="tip-end" data-tip={t('저장 (⌘↵)', 'Save (⌘↵)')} disabled={busy || !text.trim()} onClick={() => void save()}>{t('저장', 'Save')}</Button>
          </div>} />
      </div>}
      {open.length === 0 && !writing && <Empty>{t('메모가 없습니다.', 'No memos.')}</Empty>}
      {open.length > 0 && <ul className="day-rows memo-rows">{open.map(row)}</ul>}
      {done.length > 0 && <details className="memo-done" data-ui="끝낸 메모">
        <summary>{t(`끝냄 ${done.length}`, `Done ${done.length}`)}</summary>
        <ul className="day-rows memo-rows">{done.map(row)}</ul>
      </details>}
      </div>
      <MoveMemo memos={memos} />
    </WidgetBox>
  )
}
