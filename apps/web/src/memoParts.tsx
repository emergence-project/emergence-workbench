import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AGENT_NAME } from './AgentPick'
import type { Memo } from './api'
import { isoDay, monthDay } from './format'
import { paintHistory } from './historyPaint'
import { josa, t } from './i18n'
import { Icon } from './icons'
import { MemoLine, MemoText } from './memo'
import { AddMemoTag } from './MemoTags'
import { memoTags, memoTitle, splitMemo } from './memoTitle'
import { Button, IconButton, TextButton } from './parts/Button'
import { VoiceArea } from './parts/VoiceArea'
import { Card } from './parts/Card'
import { MoreMenu } from './parts/MoreMenu'
import { PaneHead } from './parts/PageHead'
import { Tag } from './parts/Tag'
import { keepMemoDraft, memoDrafts, memoMoved, NEW_MEMO, type useMemos } from './useMemos'

/** 달력 · 메모 페이지의 메모 부품: 목록의 줄, 메모 하나를 읽고 고치는 자리, 새 메모 (MemoPage.tsx). 달력 옆의 좁은 칸과 메모 탭의 넓은 칸이 같은 것을 쓴다 */

const NAMES: Record<string, string> = AGENT_NAME
const agentName = (by: string) => NAMES[by] ?? (by === 'agent' || by === 'mcp' ? t('에이전트', 'An agent') : by)

/** 「Claude가 고침」 · 「Claude가 적음」. 지금 글을 사용자가 썼으면 없음 */
export function memoByAgent(m: Memo): string | undefined {
  if (!m.agent) return undefined
  const who = agentName(m.agent.by)
  return m.agent.before === undefined ? t(`${who}${josa(who, '이')} 적음`, `Written by ${who}`) : t(`${who}${josa(who, '이')} 고침`, `Edited by ${who}`)
}

/** 목록의 메모 한 줄: 제목 · 쓴 날, 아래에 태그와 에이전트가 고친 표시. 가리키면 쓴 날 자리에 ⋯(menu) */
export function MemoPick({ m, on, onOpen, menu }: { m: Memo; on: boolean; onOpen(): void; menu: ReactNode }) {
  const tags = memoTags(m.text), by = memoByAgent(m)
  return <li className="memo-pick-row">
    <button className={`memo-pick${m.done ? ' done' : ''}${on ? ' on' : ''}`} data-ui="메모 줄" aria-current={on || undefined} onClick={onOpen}>
      <span className="memo-pick-title">{memoTitle(m.text)}</span>
      <span className="day-time">{monthDay(m.date)}</span>
      {(tags.length > 0 || by) && <span className="memo-pick-tags">{tags.map((x) => <Tag key={x} label>{x}</Tag>)}{by && <span className="memo-by" data-ui="에이전트가 고친 메모">{by}</span>}</span>}
    </button>
    <span className="memo-pick-menu hover-actions">{menu}</span>
  </li>
}

type Shared = { memos: ReturnType<typeof useMemos>; back: ReactNode }

/** 메모 하나. onWiden = 「넓게 보기」 (달력 옆의 칸에서만), start = 수정을 연 채로 (목록의 ⋯ 「수정」) */
export function OneMemo({ m, memos, back, onGone, onWiden, start = false }: Shared & { m: Memo; onGone(): void; onWiden?: (() => void) | undefined; start?: boolean }) {
  // 적던 글이 있으면 고치는 채로 연다 (다른 화면에 다녀와도 남는다)
  const [text, setText] = useState<string | null>(() => memoDrafts.get(m.id)?.text ?? (start ? m.text : null))
  const [from, setFrom] = useState(() => memoDrafts.has(m.id) ? memoDrafts.get(m.id)?.from : start ? m.text : undefined)
  const [old, setOld] = useState(false)
  const stop = () => { setText(null); memoDrafts.delete(m.id) }
  const save = async () => { if (text?.trim() && !memos.busy && await memos.edit(m, text)) stop() }
  const when = `${m.date} ${m.time}`
  const widen = onWiden && <IconButton sm data-ui="메모 넓게 보기" aria-label={t('넓게 보기', 'Open wide')} title={t('넓게 보기', 'Open wide')} onClick={onWiden}>{Icon.widen}</IconButton>
  const moved = text !== null && memoMoved(m, text, from)
  if (text !== null) return <Editor head={<>{back}<span>{when}</span></>} tools={widen} label={t('메모 수정', 'Edit memo')} text={text} busy={memos.busy} moved={moved ? m.text : undefined}
    onText={(v) => { setText(v); keepMemoDraft(m.id, v, from) }} onSave={() => void save()} onCancel={stop} />
  const edit = () => { setText(m.text); setFrom(m.text) }
  const before = m.agent?.before
  const addTag = <AddMemoTag text={m.text} all={memos.data?.memos ?? []} busy={memos.busy} onText={(v) => void memos.retag(m, v)} />
  return <>
    <PaneHead>{back}<span>{when}</span>{m.done && <Tag>{t('끝냄', 'Done')}</Tag>}<span className="sp" />
      {widen}
      <IconButton sm data-ui="메모 수정" className="tip-end" data-tip={t('수정', 'Edit')} aria-label={t('메모 수정', 'Edit memo')} onClick={edit}>{Icon.pencil}</IconButton>
      <MoreMenu small items={memos.items(m, edit, onGone)} tip={t('메모 메뉴', 'Memo menu')} ui="메모 메뉴" disabled={memos.busy} />
    </PaneHead>
    {m.agent && <div className="memo-agent" data-ui="에이전트가 고친 줄">
      <span>{agentSaid(m.agent)}</span>
      {before !== undefined && <>
        <TextButton sm aria-pressed={old} onClick={() => setOld(!old)}>{old ? t('지금 글 보기', 'Show the current text') : t('수정 전 보기', 'Show the text before')}</TextButton>
        <TextButton sm disabled={memos.busy} data-ui="메모 되돌리기" onClick={() => { setOld(false); void memos.undo(m) }}>{t('되돌리기', 'Undo')}</TextButton>
      </>}
    </div>}
    <div className="scroll"><div className="page-body memo-page-text">
      {/* 칠한 글은 옮겨 적은 사본이라 그 안의 단추는 눌리지 않는다: 「+ 태그」를 글 위에 둔다 */}
      {before === undefined ? <MemoView text={m.text} addTag={addTag} /> : old ? <MemoView text={before} /> : <><p className="memo-pick-tags memo-title-tags">{addTag}</p><ChangedMemo key={m.hash} before={before} after={m.text} /></>}
    </div></div>
  </>
}

/** 메모의 글: 첫 줄은 제목, 그 줄의 태그는 알약, 그 끝에 「+ 태그」(addTag) */
function MemoView({ text, addTag }: { text: string; addTag?: ReactNode }) {
  const { title, tags, rest } = splitMemo(text)
  return <>
    {title && <h2 className="memo-title memo-text"><MemoLine text={title} /></h2>}
    {(tags.length > 0 || addTag) && <p className="memo-pick-tags memo-title-tags">{tags.map((x) => <Tag key={x} label>{x}</Tag>)}{addTag}</p>}
    {rest && <MemoText text={rest} />}
  </>
}

function agentSaid(a: NonNullable<Memo['agent']>): string {
  const who = agentName(a.by), at = a.date === isoDay(new Date()) ? a.time : `${monthDay(a.date)} ${a.time}`
  return a.before === undefined ? t(`${who}${josa(who, '이')} ${at}에 적었습니다`, `${who} wrote this at ${at}`) : t(`${who}${josa(who, '이')} ${at}에 고쳤습니다`, `${who} edited this at ${at}`)
}

/**
 * 지금 글 위에 에이전트가 더한 말은 바탕을 칠하고, 지운 말은 줄을 그어 겹친다 (버전 기록과 같은 칠하기 historyPaint.ts).
 * 화면이 그린 글을 옮겨 적은 사본에 칠한다: 칠하기가 글 마디를 쪼개므로 React가 그린 것에 바로 하지 않는다
 */
function ChangedMemo({ before, after }: { before: string; after: string }) {
  const was = useRef<HTMLDivElement>(null), now = useRef<HTMLDivElement>(null), out = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!was.current || !now.current || !out.current) return
    const html = now.current.innerHTML
    out.current.innerHTML = html
    // 칠하지 못해도 지금 글은 보인다
    try { paintHistory(was.current, out.current, 'nh-ins ag', 'nh-del') } catch (e) { console.warn('메모의 변경사항 칠하기', e); out.current.innerHTML = html }
  }, [before, after])
  return <>
    <div ref={was} hidden><MemoView text={before} /></div>
    <div ref={now} hidden><MemoView text={after} /></div>
    <div ref={out} data-ui="변경사항을 칠한 메모" />
  </>
}

/** 고치는 사이 메모가 바뀌었을 때: 지금 글을 보이고, 덮어쓸지는 사용자가 고른다 (작업의 글 고치기와 같다, TaskZone.tsx) */
export const MemoMoved = ({ now }: { now: string }) => <Card data-ui="지금 메모">
  <p className="error-text" role="alert">{t('고치는 사이 이 메모가 바뀌었습니다. 저장하면 아래의 지금 글이 내가 적은 글로 바뀝니다.', 'This memo changed while you were editing. Saving replaces the current text below with yours.')}</p>
  <MemoText text={now} />
</Card>
export const memoSave = (moved: boolean) => moved ? t('내 글로 덮어쓰기', 'Overwrite with mine') : t('저장', 'Save')

export function NewMemo({ memos, back, onClose, onMade }: Shared & { onClose(): void; onMade(id?: string): void }) {
  const [text, setText] = useState(() => memoDrafts.get(NEW_MEMO)?.text ?? '')
  const save = async () => {
    if (!text.trim() || memos.busy) return
    const before = new Set(memos.data?.memos.map((m) => m.id))
    const list = await memos.add(text)
    if (!list) return
    memoDrafts.delete(NEW_MEMO)
    onMade(list.memos.find((m) => !before.has(m.id))?.id)
  }
  return <Editor head={<>{back}<span>{t('새 메모', 'New memo')}</span></>} label={t('메모 입력란', 'Memo input')} text={text} busy={memos.busy}
    placeholder={t('첫 줄이 제목이 됩니다. #말을 적으면 태그가 됩니다.', 'The first line becomes the title. Write #word to add a tag.')}
    onText={(v) => { setText(v); keepMemoDraft(NEW_MEMO, v) }} onSave={() => void save()} onCancel={() => { memoDrafts.delete(NEW_MEMO); onClose() }} />
}

function Editor({ head, tools, label, text, busy, moved, placeholder, onText, onSave, onCancel }: {
  head: ReactNode; tools?: ReactNode; label: string; text: string; busy: boolean; /** 그사이 바뀐 지금 글 */ moved?: string | undefined; placeholder?: string
  onText(v: string): void; onSave(): void; onCancel(): void
}) {
  return <>
    <PaneHead>{head}<span className="sp" />{tools}
      <Button sm disabled={busy} onClick={onCancel}>{t('취소', 'Cancel')}</Button>
      <Button primary sm className="tip-end" data-tip={moved === undefined ? t('저장 (⌘↵)', 'Save (⌘↵)') : undefined} disabled={busy || !text.trim()} onClick={onSave}>{memoSave(moved !== undefined)}</Button>
    </PaneHead>
    <div className="scroll"><div className="page-body"><div className="memo-edit memo-page-edit">
      {/* 바뀐 메모는 단추로만 덮어쓴다 */}
      <VoiceArea grow autoFocus aria-label={label} placeholder={placeholder} value={text} disabled={busy} onText={onText} onSend={() => { if (moved === undefined) onSave() }} />
      {moved !== undefined && <MemoMoved now={moved} />}
    </div></div></div>
  </>
}
