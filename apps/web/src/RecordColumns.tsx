import { useEffect, useState, type ReactNode } from 'react'
import { t } from './i18n'
import { Icon } from './icons'
import type { RecordFile } from './api'
import { useSlot } from './Comments'
import { fileChipClass, FileMark } from './fileIcons'
import { cardClass } from './parts/Card'
import { IconButton, TextButton } from './parts/Button'
import { lineParts, TodoDue } from './RecordLine'
import { RECORD_KIND_ICON } from './recordKindIcon'
import { kindLabel, recordTitleLabel } from './recordLabels'
import { isTalkKind, isUserTurnRecord, recordKind, recordWhen, todoTalks, type RecordAt, type SideKind } from './recordsPanelHelpers'

/** 한 칸에 먼저 보이는 수. 넘는 것은 「나머지 n개」에 */
const FIRST = 8
/** 노트별 칸은 칸이 많아 넷까지 */
const FIRST_PLACE = 4

/** 기록이 달린 노트로 가는 링크 칩 (12/26 사용자 「노트 링크」): 글 속 문서 칩과 같은 부품. 기호가 노트임을 보이므로 이름의 앞말 「노트」는 뺀다 */
export function RecordPlaceChip({ file, onOpen }: { file: RecordFile; onOpen(): void }) {
  const path = file.source?.includes('.') ? file.source : 'note.md', name = recordTitleLabel(file.title).replace(/^(노트 |Note: )/, '')
  return <button type="button" className={`memo-path ${fileChipClass(path)} record-place-chip`} data-ui="기록이 달린 곳 열기" title={t(`${name} 열기`, `Open ${name}`)} onClick={onOpen}><FileMark path={path} />{name}</button>
}

/** 칸 속 작은 카드 (12/26): 제목 두 줄 · 본문 두 줄 · 곳과 날짜. 누르면 그 자리에서 기록 카드로 펼친다 */
export function RecordTile({ rid, r, byPlace = false, working, busy, picked, onPick, onOpen, onDone, onGo }: {
  rid: string; r: RecordAt; /** 노트별 칸: 노트 칩 대신 종류를 보인다 */ byPlace?: boolean; onGo(): void; working: boolean; busy: boolean; picked?: boolean; onPick?(): void; onOpen(): void; onDone(): void
}) {
  const { file, c } = r
  // 다른 화면이 이 기록을 가리키면(알림 · 검색 · 오른쪽 칸) 펼쳐 보인다
  const active = useSlot(rid, file.target, false).active === c.id
  useEffect(() => { if (active) onOpen() }, [active]) // eslint-disable-line react-hooks/exhaustive-deps
  const kind = recordKind(c), turn = isUserTurnRecord(c), { title, rest } = lineParts(c), when = recordWhen(c.id)
  const answers = isTalkKind(kind) ? c.answers.length : todoTalks(file.comments, true).get(c.id)?.records.length ?? 0
  return <div className={cardClass({ link: true, className: `record-tile${picked ? ' on' : ''}` })} data-ui="작은 기록 카드" data-ui-item={c.id}>
    <div className="record-tile-top">
      {onPick && <input type="checkbox" className="record-pick" data-ui="기록 선택" aria-label={t(`${title} 선택`, `Select ${title}`)} checked={picked ?? false} onChange={onPick} />}
      <button type="button" className="record-tile-text" data-ui="기록 펼치기" aria-expanded={onPick ? undefined : false} onClick={onPick ?? onOpen}>
        <b>{title}</b>{rest && <span>{rest}</span>}
      </button>
      {!onPick && <IconButton sm muted disabled={busy} data-ui="기록 완료" data-tip={t('완료', 'Close')} aria-label={t(`${title} 완료`, `Close ${title}`)} onClick={onDone}>{Icon.check}</IconButton>}
    </div>
    <div className="record-tile-m">
      {byPlace && <span className="record-tile-kind"><span className="record-item-kind" aria-hidden>{RECORD_KIND_ICON[kind]}</span>{kindLabel(kind)}</span>}
      {turn && <span className="turn">{t('내 차례', 'Your turn')}</span>}
      {kind === '할 일' && <TodoDue c={c} done={false} />}
      {c.pinned && <span>{t('고정됨', 'Pinned')}</span>}
      {working ? <span>{t('답변 중…', 'Answering…')}</span> : answers > 0 && <span>{t(`답변 ${answers}`, `${answers} ${answers === 1 ? 'answer' : 'answers'}`)}</span>}
      {!byPlace && file.target !== 'project' && <RecordPlaceChip file={file} onOpen={onGo} />}
      <span title={when.title}>{when.label}</span>
    </div>
  </div>
}

interface ColumnRows { rows: RecordAt[]; isOpen(r: RecordAt): boolean; render(r: RecordAt): ReactNode }
/** 칸 속 카드들: 먼저 first개, 넘는 것은 「나머지 n개」에. isOpen인 것은 뒤쪽에 있어도 보이게 나머지까지 편다 */
function ColumnCards({ rows, first, isOpen, render }: ColumnRows & { first: number }) {
  const [all, setAll] = useState(false)
  const showAll = all || rows.slice(first).some(isOpen), left = rows.length - first
  return <>
    {rows.slice(0, first).map(render)}
    {/* 접힌 것도 그려 둔다: 알림 · 검색이 가리킨 기록이면 스스로 펼친다 */}
    {left > 0 && <div className="record-col-rest" hidden={!showAll}>{rows.slice(first).map(render)}</div>}
    {left > 0 && !showAll && <TextButton sm muted data-ui="기록 나머지" onClick={() => setAll(true)}>{t(`나머지 ${left}개`, `${left} more`)}</TextButton>}
  </>
}

/** 종류 하나의 칸: 이름 · 수 · 더하기, 그 아래 작은 카드 */
export function RecordColumn({ kind, rows, onAdd, ...cards }: ColumnRows & { kind: SideKind; onAdd(): void }) {
  return <section className="record-col" data-ui="기록 종류 칸" data-ui-item={kind} aria-label={kindLabel(kind)}>
    <h3 className="record-col-h"><span className="record-item-kind" aria-hidden>{RECORD_KIND_ICON[kind]}</span>{kindLabel(kind)} <span className="n">{rows.length}</span>
      <IconButton sm className="tip-end" data-ui="이 종류로 적기" data-tip={t(`${kindLabel(kind)} 적기`, `New ${kindLabel(kind)}`)} aria-label={t(`${kindLabel(kind)} 적기`, `New ${kindLabel(kind)}`)} onClick={onAdd}>{Icon.plus}</IconButton></h3>
    <ColumnCards rows={rows} first={FIRST} {...cards} />
    {!rows.length && <p className="record-col-none">{t('없음', 'None')}</p>}
  </section>
}

/** 노트 하나의 칸 (12/26): 이름이 그 노트로 가는 링크 칩이고, ＋는 그 노트에 적는다 */
export function RecordPlaceColumn({ file, rows, onOpenPlace, onAdd, ...cards }: ColumnRows & { file: RecordFile; onOpenPlace(): void; onAdd(): void }) {
  const name = file.target === 'project' ? t('이 프로젝트', 'This project') : recordTitleLabel(file.title), add = t(`${name}에 적기`, `Write in ${name}`)
  return <section className="record-col" data-ui="기록 노트 칸" data-ui-item={file.target} aria-label={name}>
    <h3 className="record-col-h">{file.target === 'project' ? name : <RecordPlaceChip file={file} onOpen={onOpenPlace} />} <span className="n">{rows.length}</span>
      <IconButton sm className="tip-end" data-ui="이 노트에 적기" data-tip={add} aria-label={add} onClick={onAdd}>{Icon.plus}</IconButton></h3>
    <ColumnCards rows={rows} first={FIRST_PLACE} {...cards} />
  </section>
}
