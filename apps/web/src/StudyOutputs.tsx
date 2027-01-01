import { useState } from 'react'
import { studyOfPlace, studyOutput, studyOutputUrl, studyPlaceOf } from '@rw/core'
import { useProjects } from './AgentChatParts'
import type { OutputRow, StudyBook, StudyChapter } from './api'
import { t } from './i18n'
import { OutputCard } from './OutputsPage'
import { openOutputTab, useOutputs } from './outputsView'
import { Button } from './parts/Button'
import { Card } from './parts/Card'
import { cx } from './parts/cx'
import { Dialog } from './parts/Dialog'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { LinePreview } from './StudyParts'
import type { TopicActs } from './StudyViews'

/** 장에 이은 작업물 (명세 181 PR 3). 저장은 장의 「읽을 것」에 이름과 앱 주소로 한다 (core study.ts studyOutput) */
export interface ChapterOutput { rid: string; id: string; url: string; name: string }
export const outputsOf = (c: StudyChapter): ChapterOutput[] => c.read.flatMap((r) => { const o = studyOutput(r.url); return o ? [{ ...o, url: r.url!, name: r.label }] : [] })

/** 장의 「공부 노트와 작업물」에서 노트 아래의 작업물 카드들 (명세 175 PR 3, 2027-01-01 시안 A). 프로젝트의 작업물 카드 그대로다 */
export function OutputCards({ book, list, at, acts }: { book: string; list: ChapterOutput[]; at: number; acts: TopicActs }) {
  const drop = (url: string) => void acts.chapter(at, (x) => ({ read: x.read.filter((r) => r.url !== url) }))
  return list.length ? <div className="st-outs" data-ui="주제 작업물">{list.map((o) => <OneOutput key={o.url} book={book} rid={o.rid} id={o.id} name={o.name} menu={[{ label: t('이 장에서 제거', 'Remove from this chapter'), ui: '장 작업물 제거', onClick: () => drop(o.url) }]} />)}</div> : null
}

function OneOutput({ book, rid, id, name, menu }: { book: string; rid: string; id: string; name: string; menu: MoreItem[] }) {
  const q = useOutputs(rid), o = q.data?.outputs.find((x) => x.id === id), project = useProjects()?.find((p) => p.id === rid)?.title, topic = studyOfPlace(rid)
  const place = !topic ? project : topic === book ? t('이 공부 주제', 'This study topic') : t('다른 공부 주제', 'Another study topic')
  if (o) return <OutputCard rid={rid} o={o} on={false} menu={menu} menuTip={t('더 보기', 'More')} place={place ?? rid} onPress={() => openOutputTab(rid, id)} />
  // 지웠거나 이 컴퓨터에 없는 프로젝트의 것: 적어 둔 이름은 남기고, 빼는 것은 사용자가 한다
  return (
    <Card className="st-out-gone" data-ui="없는 작업물" data-ui-item={name}>
      <div className="st-note-h"><b title={name}><LinePreview text={name} /></b><span className="sp" /><MoreMenu small ui="작업물 메뉴" items={menu} /></div>
      <p className="st-none">{q.isPending ? t('읽는 중…', 'Reading…') : t('작업물을 찾지 못했습니다. 삭제했거나 이 컴퓨터에 없는 프로젝트의 것입니다.', 'Output not found. It was deleted, or its project is not on this computer.')}</p>
    </Card>
  )
}

/** 이 장에 더할 수 있는 작업물: 보관한 것과 이미 이 장에 있는 것은 뺀다. 최근 것부터 */
const addable = (rid: string, all: OutputRow[] | undefined, has: string[]) => (all ?? []).filter((o) => o.stored !== 'archived' && !has.includes(studyOutputUrl(rid, o.id))).sort((a, b) => b.updated.localeCompare(a.updated))

/** 왼쪽의 곳 하나: 이름과 더할 수 있는 수 */
function PlaceRow({ rid, name, on, has, onPick }: { rid: string; name: string; on: boolean; has: string[]; onPick(): void }) {
  const q = useOutputs(rid)
  return <button type="button" className={cx('st-row', on && 'on')} aria-pressed={on} title={name} data-ui="작업물이 있는 곳" data-ui-item={name} onClick={onPick}><span className="st-browse-name">{name}</span><span className="st-n">{q.data ? addable(rid, q.data.outputs, has).length : ''}</span></button>
}

/** 작업물 추가 (2027-01-01 사용자가 고른 시안): 왼쪽에서 이 공부 주제나 프로젝트를 고르고, 오른쪽의 카드를 훑으며 고른다. 처음에는 주제가 시작된 프로젝트 */
export function OutputPick({ book, has, busy, onAdd, onClose }: { book: StudyBook; has: string[]; busy: boolean; onAdd(url: string, name: string): Promise<boolean>; onClose(): void }) {
  const projects = useProjects() ?? [], own = studyPlaceOf(book.id)
  const [chosen, setChosen] = useState(book.from ?? ''), [q, setQ] = useState(''), [id, setId] = useState('')
  const rid = chosen === own || projects.some((p) => p.id === chosen) ? chosen : own
  const list = useOutputs(rid), words = q.trim().toLowerCase(), all = addable(rid, list.data?.outputs, has)
  const found = all.filter((o) => !words || `${o.name} ${o.description ?? ''}`.toLowerCase().includes(words))
  const pick = found.find((o) => o.id === id)
  const nameOf = (x: string) => (x === own ? t('이 공부 주제', 'This study topic') : projects.find((p) => p.id === x)?.title ?? x)
  const row = (x: string) => <PlaceRow key={x} rid={x} name={nameOf(x)} on={x === rid} has={has} onPick={() => { setChosen(x); setId(''); setQ('') }} />
  const add = async () => { if (pick && await onAdd(studyOutputUrl(rid, pick.id), pick.name)) onClose() }
  return (
    <Dialog title={t('작업물 추가', 'Add output')} ui="장 작업물 추가" wide className="st-browse" onClose={onClose} footer={<>
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={busy || !pick} onClick={() => void add()}>{t('추가', 'Add')}</Button>
    </>}>
      <div className="st-browse-in">
        <div className="st-browse-places" role="group" aria-label={t('작업물이 있는 곳', 'Where the outputs are')}>
          <span className="st-cap">{t('라이브러리', 'Library')}</span>{row(own)}
          {projects.length > 0 && <><span className="st-cap">{t('프로젝트', 'Projects')}</span>{projects.map((p) => row(p.id))}</>}
        </div>
        <div className="st-browse-main">
          <div className="st-browse-h"><b title={nameOf(rid)}>{nameOf(rid)}</b>
            <input type="search" value={q} aria-label={t('이름으로 좁히기', 'Narrow by name')} placeholder={t('이름으로 좁히기', 'Narrow by name')} onChange={(e) => { setQ(e.target.value); setId('') }} /></div>
          <div className="st-browse-grid" data-ui="추가할 작업물">
            {found.map((o) => <OutputCard key={o.id} rid={rid} o={o} on={id === o.id} onPress={() => setId(o.id)} />)}
            {!found.length && <p className="st-none">{list.error ? list.error.message : list.isPending ? t('읽는 중…', 'Reading…') : words ? t('맞는 작업물이 없습니다.', 'No matches.') : all.length || rid !== own ? t('추가할 작업물이 없습니다.', 'No outputs to add.') : t('추가할 파일이 없습니다. 장에 파일을 끌어다 놓거나 「파일 올리기…」로 올립니다.', 'No files to add. Drop a file on the chapter or use "Upload a file…".')}</p>}
          </div>
        </div>
      </div>
    </Dialog>
  )
}
