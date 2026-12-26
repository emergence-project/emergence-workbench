import { useState, type ReactNode } from 'react'
import type { Memo } from './api'
import { monthDay } from './format'
import { t } from './i18n'
import { Icon } from './icons'
import { MemoText } from './memo'
import { memoTags, memoTitle } from './memoTitle'
import { Button, IconButton } from './parts/Button'
import { Empty } from './parts/Empty'
import { ListArea } from './parts/ListArea'
import { MoreMenu } from './parts/MoreMenu'
import { PaneHead } from './parts/PageHead'
import { Tag } from './parts/Tag'
import { useNarrow } from './phoneLayout'
import { go } from './router'
import { keepMemoDraft, memoDrafts, NEW_MEMO, useMemos } from './useMemos'
import { usePhone } from './phoneLayout'

/**
 * 메모 페이지 (12/26 사용자 결정 「메모 페이지로 하자」, #/memos[/<메모>]): 홈의 달력 메모를 크게 읽고 고친다.
 * 왼쪽은 목록(제목과 태그, 같은 날 피드백), 오른쪽은 고른 메모의 글 전체. 「수정」을 누르면 그 자리가 넓은 입력란이 된다.
 * 새 메모는 #/memos/new. 좁은 화면에서는 목록과 메모를 한 번에 하나씩 보인다.
 */
export function MemoPage({ id }: { id?: string }) {
  const memos = useMemos()
  const narrow = useNarrow(), phone = usePhone()
  const list = () => go({ page: 'memos' })
  const { data } = memos
  if (!data) return <main className="stage full" data-ui="메모 화면"><section className="pane"><p className="muted memo-page-note">{memos.error ? memos.error.message : t('불러오는 중…', 'Loading…')}</p></section></main>
  if (!data.on) return <main className="stage full" data-ui="메모 화면"><section className="pane"><Empty center>{t('피드백 폴더가 없어 메모를 적을 수 없습니다.', 'There is no feedback folder, so memos cannot be written.')}</Empty></section></main>

  const open = data.memos.filter((m) => !m.done)
  const done = data.memos.filter((m) => m.done)
  // 넓은 화면에서 고른 것이 없으면 가장 최근 메모를 보인다
  const at = id ?? (narrow ? undefined : open[0]?.id)
  const picked = data.memos.find((m) => m.id === at)
  const back = narrow && !phone && <IconButton sm data-ui="메모 목록으로" aria-label={t('메모 목록으로', 'Back to memos')} title={t('메모 목록으로', 'Back to memos')} onClick={list}>{Icon.back}</IconButton>

  const row = (m: Memo) => {
    const tags = memoTags(m.text)
    return <li key={m.id}>
      <button className={`memo-pick${m.done ? ' done' : ''}${m.id === at ? ' on' : ''}`} data-ui="메모 줄" aria-current={m.id === at || undefined} onClick={() => go({ page: 'memos', id: m.id })}>
        <span className="memo-pick-title">{memoTitle(m.text)}</span>
        <span className="day-time">{monthDay(m.date)}</span>
        {tags.length > 0 && <span className="memo-pick-tags">{tags.map((x) => <Tag key={x} label>{x}</Tag>)}</span>}
      </button>
    </li>
  }

  return (
    <main className={`stage ${narrow ? 'full' : 'memo-page'}`} data-ui="메모 화면">
      {(!narrow || !at) && <section className="pane" data-ui="메모 목록">
        <PaneHead><span>{t(`메모 ${open.length}`, `Memos ${open.length}`)}</span><span className="sp" />
          <Button sm data-ui="메모 적기" onClick={() => go({ page: 'memos', id: NEW_MEMO })}>{t('＋ 메모 적기', '＋ Write a memo')}</Button>
        </PaneHead>
        <div className="scroll memo-page-list">
          {open.length === 0 && <Empty>{t('메모가 없습니다.', 'No memos.')}</Empty>}
          {open.length > 0 && <ul className="day-rows">{open.map(row)}</ul>}
          {done.length > 0 && <details className="memo-done" data-ui="끝낸 메모" open={picked?.done || undefined}>
            <summary>{t(`끝냄 ${done.length}`, `Done ${done.length}`)}</summary>
            <ul className="day-rows">{done.map(row)}</ul>
          </details>}
        </div>
      </section>}
      {(!narrow || at) && <section className="pane" data-ui="메모 본문">
        {at === NEW_MEMO ? <NewMemo memos={memos} back={back} onClose={list} />
          : picked ? <OneMemo key={picked.id} m={picked} memos={memos} back={back} onGone={list} />
            : <><PaneHead>{back}</PaneHead><Empty center>{at ? t('이 메모는 삭제했거나 피드백으로 옮겼습니다.', 'This memo was deleted or moved to feedback.') : t('메모가 없습니다.', 'No memos.')}</Empty></>}
      </section>}
    </main>
  )
}

type Shared = { memos: ReturnType<typeof useMemos>; back: ReactNode }

function OneMemo({ m, memos, back, onGone }: Shared & { m: Memo; onGone(): void }) {
  // 적던 글이 있으면 고치는 채로 연다 (다른 화면에 다녀와도 남는다)
  const [text, setText] = useState<string | null>(() => memoDrafts.get(m.id) ?? null)
  const stop = () => { setText(null); memoDrafts.delete(m.id) }
  const save = async () => { if (text?.trim() && !memos.busy && await memos.edit(m, text)) stop() }
  const when = `${m.date} ${m.time}`
  if (text !== null) return <Editor head={<>{back}<span>{when}</span></>} label={t('메모 수정', 'Edit memo')} text={text} busy={memos.busy}
    onText={(v) => { setText(v); keepMemoDraft(m.id, v) }} onSave={() => void save()} onCancel={stop} />
  const edit = () => setText(m.text)
  return <>
    <PaneHead>{back}<span>{when}</span>{m.done && <Tag>{t('끝냄', 'Done')}</Tag>}<span className="sp" />
      <Button sm data-ui="메모 수정" onClick={edit}>{t('수정', 'Edit')}</Button>
      <MoreMenu small items={memos.items(m, edit, onGone)} tip={t('메모 메뉴', 'Memo menu')} ui="메모 메뉴" disabled={memos.busy} />
    </PaneHead>
    <div className="scroll"><div className="page-body memo-page-text"><MemoText text={m.text} /></div></div>
  </>
}

function NewMemo({ memos, back, onClose }: Shared & { onClose(): void }) {
  const [text, setText] = useState(() => memoDrafts.get(NEW_MEMO) ?? '')
  const save = async () => {
    if (!text.trim() || memos.busy) return
    const before = new Set(memos.data?.memos.map((m) => m.id))
    const list = await memos.add(text)
    if (!list) return
    memoDrafts.delete(NEW_MEMO)
    const made = list.memos.find((m) => !before.has(m.id))
    go({ page: 'memos', ...(made && { id: made.id }) })
  }
  return <Editor head={<>{back}<span>{t('새 메모', 'New memo')}</span></>} label={t('메모 입력란', 'Memo input')} text={text} busy={memos.busy}
    placeholder={t('첫 줄이 제목이 됩니다. #말을 적으면 태그가 됩니다.', 'The first line becomes the title. Write #word to add a tag.')}
    onText={(v) => { setText(v); keepMemoDraft(NEW_MEMO, v) }} onSave={() => void save()} onCancel={() => { memoDrafts.delete(NEW_MEMO); onClose() }} />
}

function Editor({ head, label, text, busy, placeholder, onText, onSave, onCancel }: {
  head: ReactNode; label: string; text: string; busy: boolean; placeholder?: string
  onText(v: string): void; onSave(): void; onCancel(): void
}) {
  return <>
    <PaneHead>{head}<span className="sp" />
      <Button sm disabled={busy} onClick={onCancel}>{t('취소', 'Cancel')}</Button>
      <Button primary sm className="tip-end" data-tip={t('저장 (⌘↵)', 'Save (⌘↵)')} disabled={busy || !text.trim()} onClick={onSave}>{t('저장', 'Save')}</Button>
    </PaneHead>
    <div className="scroll"><div className="page-body"><div className="memo-edit memo-page-edit">
      <ListArea grow autoFocus aria-label={label} placeholder={placeholder} value={text} disabled={busy} onText={onText} onSend={onSave} />
    </div></div></div>
  </>
}
