import { useState } from 'react'
import { studyOutput, studyOutputUrl } from '@rw/core'
import { useProjects } from './AgentChatParts'
import type { StudyBook, StudyChapter } from './api'
import { t } from './i18n'
import { OutputCard } from './OutputsPage'
import { formatLabel, openOutputTab, useOutputs, whenShort } from './outputsView'
import { Button } from './parts/Button'
import { Card } from './parts/Card'
import { Dialog } from './parts/Dialog'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { Select } from './parts/Select'
import { Sec } from './StudyParts'
import type { TopicActs } from './StudyViews'

/** 장의 작업물 (명세 181 PR 3): 장에 이은 작업물을 프로젝트의 작업물 카드로 보인다. 저장은 장의 「읽을 것」에 이름과 앱 주소로 한다 (core study.ts studyOutput) */
export function ChapterOutputs({ book, c, at, acts }: { book: StudyBook; c: StudyChapter; at: number; acts: TopicActs }) {
  const list = c.read.flatMap((r) => { const o = studyOutput(r.url); return o ? [{ ...o, url: r.url!, name: r.label }] : [] })
  const drop = (url: string) => void acts.chapter(at, (x) => ({ read: x.read.filter((r) => r.url !== url) }))
  return (
    <Sec ui="주제 작업물" name={t('작업물', 'Outputs')} n={list.length || ''} add={t('작업물 추가', 'Add an output')}
      adding={(close) => <OutputPick book={book} has={list.map((x) => x.url)} busy={acts.busy} onClose={close}
        // 체크한 것으로 적는다: 만든 결과라 읽을 것에 남은 수로 세지 않는다 (작업물 칸이 없는 옛 앱에서도)
        onAdd={(url, text) => acts.chapter(at, (x) => ({ read: [...x.read, { text, url, done: true }] }))} />}>
      {list.length ? <div className="st-outs">{list.map((o) => <OneOutput key={o.url} rid={o.rid} id={o.id} name={o.name} menu={[{ label: t('이 장에서 제거', 'Remove from this chapter'), ui: '장 작업물 제거', onClick: () => drop(o.url) }]} />)}</div>
        : <p className="st-none">{t('이 장에서 만든 작업물이 없습니다.', 'No outputs for this chapter yet.')}</p>}</Sec>
  )
}

function OneOutput({ rid, id, name, menu }: { rid: string; id: string; name: string; menu: MoreItem[] }) {
  const q = useOutputs(rid), o = q.data?.outputs.find((x) => x.id === id), place = useProjects()?.find((p) => p.id === rid)?.title
  if (o) return <OutputCard rid={rid} o={o} on={false} menu={menu} menuTip={t('더 보기', 'More')} place={place ?? rid} onPress={() => openOutputTab(rid, id)} />
  // 지웠거나 이 컴퓨터에 없는 프로젝트의 것: 적어 둔 이름은 남기고, 빼는 것은 사용자가 한다
  return (
    <Card className="st-out-gone" data-ui="없는 작업물" data-ui-item={name}>
      <div className="st-note-h"><b title={name}>{name}</b><span className="sp" /><MoreMenu small ui="작업물 메뉴" items={menu} /></div>
      <p className="st-none">{q.isPending ? t('읽는 중…', 'Reading…') : t('작업물을 찾지 못했습니다. 삭제했거나 이 컴퓨터에 없는 프로젝트의 것입니다.', 'Output not found. It was deleted, or its project is not on this computer.')}</p>
    </Card>
  )
}

/** 한 번에 보이는 수 */
const FOUND = 8

/** 작업물 추가: 프로젝트를 고르고 이름으로 찾는다. 처음에는 주제가 시작된 프로젝트 */
function OutputPick({ book, has, busy, onAdd, onClose }: { book: StudyBook; has: string[]; busy: boolean; onAdd(url: string, name: string): Promise<boolean>; onClose(): void }) {
  const projects = useProjects() ?? []
  const [chosen, setChosen] = useState(book.from ?? ''), [q, setQ] = useState(''), [id, setId] = useState('')
  const rid = projects.some((p) => p.id === chosen) ? chosen : projects[0]?.id ?? ''
  const list = useOutputs(rid, !!rid), words = q.trim().toLowerCase()
  const found = (list.data?.outputs ?? []).filter((o) => o.stored !== 'archived' && !has.includes(studyOutputUrl(rid, o.id)) && (!words || `${o.name} ${o.description ?? ''}`.toLowerCase().includes(words)))
    .sort((a, b) => b.updated.localeCompare(a.updated))
  const pick = found.find((o) => o.id === id)
  const add = async () => { if (pick && await onAdd(studyOutputUrl(rid, pick.id), pick.name)) onClose() }
  return (
    <Dialog title={t('작업물 추가', 'Add output')} ui="장 작업물 추가" wide onClose={onClose} footer={<>
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={busy || !pick} onClick={() => void add()}>{t('추가', 'Add')}</Button>
    </>}>
      <div className="st-form">
        <label className="field"><span>{t('프로젝트', 'Project')}</span><Select value={rid} onChange={(e) => { setChosen(e.target.value); setId('') }}>{projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</Select></label>
        <label className="field"><span>{t('작업물에서 찾기', 'Search outputs')}</span><input type="search" autoFocus value={q} placeholder={t('이름 · 설명', 'Name or description')} onChange={(e) => { setQ(e.target.value); setId('') }} /></label>
        <div className="st-found" role="radiogroup" aria-label={t('찾은 작업물', 'Matches')}>
          {found.slice(0, FOUND).map((o) => <button key={o.id} type="button" role="radio" aria-checked={id === o.id} className={id === o.id ? 'on' : ''} data-ui="추가할 작업물 줄" data-ui-item={o.name} title={o.description ?? o.name} onClick={() => setId(o.id)}><span className="st-title">{o.name}</span><span className="st-n">{formatLabel(o)} · {whenShort(o.updated)}</span></button>)}
          {!found.length ? <p className="st-none">{list.error ? list.error.message : rid && list.isPending ? t('읽는 중…', 'Reading…') : words ? t('맞는 작업물이 없습니다.', 'No matches.') : t('추가할 작업물이 없습니다.', 'No outputs to add.')}</p>
            : found.length > FOUND && <p className="st-none">{t(`${found.length - FOUND}개가 더 있습니다. 찾는 말을 적으면 줄어듭니다.`, `${found.length - FOUND} more. Type to narrow down.`)}</p>}
        </div>
      </div>
    </Dialog>
  )
}
