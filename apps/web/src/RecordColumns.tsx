import { useEffect, useState, type ReactNode } from 'react'
import { t } from './i18n'
import { Icon } from './icons'
import { useSlot } from './Comments'
import { AgentLogo } from './agentLogos'
import { cardClass, CardThread } from './parts/Card'
import { agentFace } from './parts/NameTag'
import { IconButton, TextButton } from './parts/Button'
import { lineParts, TodoDue } from './RecordLine'
import { RecordPlaceChip } from './RecordPlaceChip'
import { RECORD_KIND_ICON } from './recordKindIcon'
import { kindLabel } from './recordLabels'
import { lastConclusion, recordKind, recordWhen, turnsIn, type RecordAt, type SideKind } from './recordsPanelHelpers'

/** 한 칸에 먼저 보이는 수. 넘는 것은 「나머지 n개」에 */
const FIRST = 8

/** 칸 속 작은 카드 (12/26): 제목 두 줄 · 본문 두 줄 · 곳과 날짜. 누르면 그 자리에서 기록 카드로 펼친다 */
export function RecordTile({ rid, r, byPlace = false, mark = false, spot, working, busy, picked, onPick, onOpen, onDone, onGo }: {
  rid: string; r: RecordAt; /** 노트 하나를 골랐다: 이름이 머릿줄에 있어 칩을 두지 않는다 */ byPlace?: boolean; /** 칸 머리가 없는 목록(오른쪽 사이드바): 제목 앞에 종류 아이콘 */ mark?: boolean; /** 문서 안의 자리. 누르면 그 자리로 간다 */ spot?: string; onGo(): void; working: boolean; busy: boolean; picked?: boolean; onPick?(): void; onOpen(): void; onDone(): void
}) {
  const { file, c } = r
  // 다른 화면이 이 기록을 가리키면(알림 · 검색 · 오른쪽 칸) 펼쳐 보인다
  const active = useSlot(rid, file.target, false).active === c.id
  useEffect(() => { if (active) onOpen() }, [active]) // eslint-disable-line react-hooks/exhaustive-deps
  const kind = recordKind(c), turn = turnsIn(r) > 0, { title, rest } = lineParts(c), when = recordWhen(c.id)
  const last = lastConclusion(file.comments, c)
  return <div className="record-unit"><div className={cardClass({ link: true, className: `record-tile${picked ? ' on' : ''}` })} data-ui="작은 기록 카드" data-ui-item={c.id}>
    <div className="record-tile-top">
      {onPick && <input type="checkbox" className="record-pick" data-ui="기록 선택" aria-label={t(`${title} 선택`, `Select ${title}`)} checked={picked ?? false} onChange={onPick} />}
      {mark && <span className="record-item-kind" title={kindLabel(kind)} role="img" aria-label={kindLabel(kind)}>{RECORD_KIND_ICON[kind] ?? Icon.memo}</span>}
      <button type="button" className="record-tile-text" data-ui="기록 펼치기" aria-expanded={onPick ? undefined : false} onClick={onPick ?? onOpen}>
        <b>{title}</b>{rest && <span>{rest}</span>}
      </button>
      {!onPick && <IconButton sm muted disabled={busy} data-ui="기록 완료" data-tip={t('완료', 'Close')} aria-label={t(`${title} 완료`, `Close ${title}`)} onClick={onDone}>{Icon.check}</IconButton>}
    </div>
    {c.quote && c.body.trim() && <blockquote className="kcard-quote record-tile-quote" style={c.color ? { borderColor: `var(--paint-${c.color})` } : undefined}>{c.quote}</blockquote>}
    {/* 아래 줄은 늘 한 줄: 왼쪽 상태 · 노트 칩(모자라면 줄임), 오른쪽 끝 날짜 */}
    <div className="record-tile-m">
      {turn && <span className="turn">{t('내 차례', 'Your turn')}</span>}
      {kind === '할 일' && <TodoDue c={c} done={false} />}
      {c.pinned && <span>{t('고정됨', 'Pinned')}</span>}
      {!byPlace && file.target !== 'project' && <RecordPlaceChip file={file} onOpen={onGo} />}
      {spot && (byPlace || file.target === 'project') && <TextButton sm data-ui="그 자리로 가기" data-tip={t('그 자리로 가기', 'Go to the spot')} onClick={onGo}>{spot}</TextButton>}
      {!!last && last.count > 1 && <span>{t(`답변 ${last.count}`, `${last.count} answers`)}</span>}
      <span className="record-tile-when" title={when.title}>{when.label}</span>
    </div>
  </div>
    {/* 에이전트의 답 (12/26 사용자 「결론 한 줄, 과정은 접기」): 결론만 보이고, 주고받은 글은 카드를 펼치면 다 보인다. 답은 카드 상자 바깥에 둔다 */}
    {(working || last) && <CardThread data-ui="답 결론">
      <button type="button" disabled={!!onPick} onClick={onOpen} className={`kcard-thread-line record-tile-say${working ? ' is-wait' : ''}`}><span className="name-tag">{agentFace(last?.by ?? 'claude-code').kind && <AgentLogo agent={agentFace(last?.by ?? 'claude-code').kind!} />}</span>
        <span className="record-tile-end">{working ? t('답변 중…', 'Answering…') : last!.text}</span></button>
    </CardThread>}
  </div>
}

interface ColumnRows { rows: RecordAt[]; isOpen(r: RecordAt): boolean; render(r: RecordAt): ReactNode }
/** 칸 속 카드들: 먼저 FIRST개, 넘는 것은 「나머지 n개」에. isOpen인 것은 뒤쪽에 있어도 보이게 나머지까지 편다 */
function ColumnCards({ rows, isOpen, render }: ColumnRows) {
  const [all, setAll] = useState(false)
  const showAll = all || rows.slice(FIRST).some(isOpen), left = rows.length - FIRST
  return <>
    {rows.slice(0, FIRST).map(render)}
    {/* 접힌 것도 그려 둔다: 알림 · 검색이 가리킨 기록이면 스스로 펼친다 */}
    {left > 0 && <div className="record-col-rest" hidden={!showAll}>{rows.slice(FIRST).map(render)}</div>}
    {left > 0 && !showAll && <TextButton sm muted data-ui="기록 나머지" onClick={() => setAll(true)}>{t(`나머지 ${left}개`, `${left} more`)}</TextButton>}
  </>
}

/** 종류 하나의 칸: 이름 · 수 · 더하기, 그 아래 작은 카드 */
export function RecordColumn({ kind, rows, onAdd, ...cards }: ColumnRows & { kind: SideKind; onAdd(): void }) {
  return <section className="record-col" data-ui="기록 종류 칸" data-ui-item={kind} aria-label={kindLabel(kind)}>
    <h3 className="record-col-h"><span className="record-item-kind" aria-hidden>{RECORD_KIND_ICON[kind]}</span>{kindLabel(kind)} <span className="n">{rows.length}</span>
      <IconButton sm className="tip-end" data-ui="이 종류로 적기" data-tip={t(`${kindLabel(kind)} 적기`, `New ${kindLabel(kind)}`)} aria-label={t(`${kindLabel(kind)} 적기`, `New ${kindLabel(kind)}`)} onClick={onAdd}>{Icon.plus}</IconButton></h3>
    <ColumnCards rows={rows} {...cards} />
    {!rows.length && <p className="record-col-none">{t('없음', 'None')}</p>}
  </section>
}
