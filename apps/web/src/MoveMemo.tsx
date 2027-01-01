import { useState, type ReactNode } from 'react'
import { useProjects } from './AgentChatParts'
import type { ResearchListItem } from './api'
import { t } from './i18n'
import { Icon } from './icons'
import { memoTitle } from './memoTitle'
import { Tile } from './MoveFrame'
import { Button } from './parts/Button'
import { cx } from './parts/cx'
import { Dialog } from './parts/Dialog'
import { FindBox } from './parts/FindBox'
import type { MemoPlace, useMemos } from './useMemos'

/**
 * 「메모 옮기기」 창 (1/1 사용자 결정): 메모를 프로젝트의 기록이나 피드백 제안으로 옮긴다. 줄 모양은 노트를 옮기는 창의 틀(MoveFrame.tsx)과 같다.
 * 메모에는 바뀌는 링크나 함께 옮기는 것이 없어, 두 칸인 그 틀 대신 사용자가 고른 시안대로 한 칸이다.
 * 무엇을 옮기는지는 useMemos의 moving이 안다: 홈 위젯과 메모 페이지가 이 창을 하나씩 둔다
 */
export function MoveMemo({ memos }: { memos: ReturnType<typeof useMemos> }) {
  const projects = useProjects()
  const m = memos.moving && memos.data?.memos.find((x) => x.id === memos.moving)
  return m ? <MoveMemoDialog key={m.id} title={memoTitle(m.text)} projects={projects} busy={memos.busy} onClose={memos.stopMove} onMove={(to) => void memos.move(m, to)} /> : null
}

export function MoveMemoDialog({ title, projects, busy, onClose, onMove }: { title: string; projects: ResearchListItem[] | undefined; busy: boolean; onClose(): void; onMove(to: MemoPlace): void }) {
  const [find, setFind] = useState('')
  const [to, setTo] = useState<MemoPlace | null>(null)
  return (
    <Dialog title={t('메모 옮기기', 'Move memo')} ui="메모 옮기기" className="memo-move" onClose={onClose} footer={<>
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary data-ui="메모 옮기기 확인" disabled={!to || busy} onClick={() => { if (to) onMove(to) }}>{busy ? t('옮기는 중…', 'Moving…') : t('옮기기', 'Move')}</Button>
    </>}>
      <p className="memo-move-what">{title}</p>
      <FindBox slash={false} value={find} onChange={(e) => setFind(e.target.value)} placeholder={t('옮길 곳 찾기', 'Find a place')} aria-label={t('옮길 곳 찾기', 'Find a place')} data-ui="옮길 곳 찾기" />
      <MemoPlaces projects={projects} find={find} to={to} onPick={setTo} />
    </Dialog>
  )
}

/** 옮길 곳 목록: 이 컴퓨터에서 열 수 있는 프로젝트의 기록, 그 아래 피드백 제안 */
export function MemoPlaces({ projects, find, to, onPick }: { projects: ResearchListItem[] | undefined; find: string; to: MemoPlace | null; onPick(to: MemoPlace): void }) {
  const q = find.trim().toLowerCase()
  const feedback = t('피드백 제안', 'Feedback suggestion'), showFeedback = feedback.toLowerCase().includes(q)
  const rows = (projects ?? []).filter((p) => p.available && p.title.toLowerCase().includes(q))
  const line = (key: string, place: MemoPlace, title: string, icon: ReactNode, on: boolean) =>
    <button key={key} type="button" className={cx('sr-row', on && 'on')} aria-pressed={on} title={title} data-ui="옮길 곳" data-ui-item={key} onClick={() => onPick(place)}>
      {icon}<span className="sr-title">{title}</span>{on && <span className="sr-kind"><span className="sr-icon" aria-hidden>{Icon.check}</span></span>}
    </button>
  return <div className="mv-list" data-ui="옮길 곳 목록">
    {!projects && <p className="muted mv-wait">{t('읽는 중…', 'Loading…')}</p>}
    {rows.length > 0 && <div><div className="sr-head">{t('프로젝트의 기록', 'Project records')}</div>
      {rows.map((p) => line(p.id, { kind: 'project', rid: p.id }, p.title, <Tile rid={p.id} title={p.title} />, to?.kind === 'project' && to.rid === p.id))}</div>}
    {showFeedback && <div><div className="sr-head">{t('앱', 'App')}</div>
      {line('feedback', { kind: 'feedback' }, feedback, <span className="sr-icon" aria-hidden>{Icon.feedback}</span>, to?.kind === 'feedback')}</div>}
    {projects && !rows.length && !showFeedback && <p className="muted mv-wait">{t('맞는 곳이 없습니다', 'No match')}</p>}
  </div>
}
