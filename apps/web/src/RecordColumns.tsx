import { useEffect, useState, type ReactNode } from 'react'
import { t } from './i18n'
import { Icon } from './icons'
import { useSlot } from './Comments'
import { cardClass } from './parts/Card'
import { CardGrid } from './parts/CardGrid'
import { IconButton, TextButton } from './parts/Button'
import { lineParts, TodoDue } from './RecordLine'
import { RecordPlaceChip } from './RecordPlaceChip'
import { RECORD_KIND_ICON } from './recordKindIcon'
import { kindLabel } from './recordLabels'
import { endedUnanswered, isAgentAskTurn, lastConclusion, recordKind, recordWhen, turnsIn, type RecordAt } from './recordsPanelHelpers'

/** 격자에 먼저 보이는 수. 넘는 것은 「나머지 n개」에. 한 줄이 둘 · 셋 · 넷이어도 끝줄이 찬다 */
const FIRST = 24

/** 작은 기록 카드 (12/26): 제목 두 줄 · 본문 두 줄 · 곳과 날짜. 누르면 그 자리에서 기록 카드로 펼친다 */
export function RecordTile({ rid, r, byPlace = false, spot, working, busy, picked, onPick, onOpen, onDone, onGo }: {
  rid: string; r: RecordAt; /** 노트 하나를 골랐다: 이름이 머릿줄에 있어 칩을 두지 않는다 */ byPlace?: boolean; /** 문서 안의 자리. 누르면 그 자리로 간다 */ spot?: string; onGo(): void; working: boolean; busy: boolean; picked?: boolean; onPick?(): void; onOpen(): void; onDone(): void
}) {
  const { file, c } = r
  // 다른 화면이 이 기록을 가리키면(알림 · 검색 · 오른쪽 칸) 펼쳐 보인다
  const active = useSlot(rid, file.target, false).active === c.id
  useEffect(() => { if (active) onOpen() }, [active]) // eslint-disable-line react-hooks/exhaustive-deps
  const kind = recordKind(c), turn = turnsIn(r) > 0, { title, rest } = lineParts(c), when = recordWhen(c.id)
  const last = lastConclusion(file.comments, c)
  return <div className={cardClass({ link: true, className: `record-tile${picked ? ' on' : ''}` })} data-ui="작은 기록 카드" data-ui-item={c.id}>
    <div className="record-tile-top">
      {onPick && <input type="checkbox" className="record-pick" data-ui="기록 선택" aria-label={t(`${title} 선택`, `Select ${title}`)} checked={picked ?? false} onChange={onPick} />}
      <span className="record-item-kind" title={kindLabel(kind)} role="img" aria-label={kindLabel(kind)}>{RECORD_KIND_ICON[kind] ?? Icon.memo}</span>
      <button type="button" className="record-tile-text" data-ui="기록 펼치기" aria-expanded={onPick ? undefined : false} onClick={onPick ?? onOpen}>
        <b>{title}</b>{rest && <span>{rest}</span>}
      </button>
      {!onPick && <IconButton sm muted disabled={busy} data-ui="기록 완료" data-tip={t('완료', 'Close')} aria-label={t(`${title} 완료`, `Close ${title}`)} onClick={onDone}>{Icon.check}</IconButton>}
    </div>
    {c.quote && c.body.trim() && <blockquote className="kcard-quote record-tile-quote" style={c.color ? { borderColor: `var(--paint-${c.color})` } : undefined}>{c.quote}</blockquote>}
    {/* 아래 줄은 늘 한 줄: 왼쪽 상태 · 노트 칩(모자라면 줄임), 오른쪽 끝 날짜 */}
    <div className="record-tile-m">
      {/* 내가 물은 것에 답이 와서 내 차례면 그렇게 적는다: 무엇을 할 차례인지 보이게 (12/27) */}
      {turn && <span className="turn">{isAgentAskTurn(c) ? t('내 차례', 'Your turn') : endedUnanswered(c) ? t('답을 받지 못함', 'No answer came') : t('답이 왔습니다', 'Answer in')}</span>}
      {kind === '할 일' && <TodoDue c={c} done={false} />}
      {c.pinned && <span>{t('고정됨', 'Pinned')}</span>}
      {!byPlace && file.target !== 'project' && <RecordPlaceChip file={file} onOpen={onGo} />}
      {spot && (byPlace || file.target === 'project') && <TextButton sm data-ui="그 자리로 가기" data-tip={t('그 자리로 가기', 'Go to the spot')} onClick={onGo}>{spot}</TextButton>}
      {/* 달린 답 (12/26 사용자 「일반적으로는 접어두고 말풍선으로」): 말풍선과 수만. 누르면 카드 상자 바깥에 「ㄴ」로 펼치고, 가리키면 마지막 답의 결론이 보인다 */}
      {(working || last) && <TextButton sm muted className="record-tile-say tip-end tip-wrap" disabled={!!onPick} data-ui="답 펼치기" data-tip={working ? t('에이전트가 답을 쓰는 중', 'The agent is answering') : last!.text} aria-label={working ? t('답변 중', 'Answering') : t(`답변 ${last!.count} 펼치기`, `Show ${last!.count} answers`)} onClick={onOpen}>{Icon.comment}{working ? t('답변 중…', 'Answering…') : last!.count}</TextButton>}
      <span className="record-tile-when" title={when.title}>{when.label}</span>
    </div>
  </div>
}

/**
 * 넓은 기록 화면의 카드 격자 (12/28 시안 「가」): 종류를 가리지 않은 한 목록을 왼쪽 위부터 놓는다. 펼친 카드는 한 줄 전체를 쓴다.
 * 먼저 FIRST개, 넘는 것은 「나머지 n개」에. isOpen인 것은 뒤쪽에 있어도 보이게 나머지까지 편다
 */
export function RecordCards({ rows, isOpen, render }: { rows: RecordAt[]; isOpen(r: RecordAt): boolean; render(r: RecordAt): ReactNode }) {
  const [all, setAll] = useState(false)
  const rest = rows.slice(FIRST), showAll = all || rest.some(isOpen)
  const grid = (list: RecordAt[], hidden = false) => <CardGrid min="min(280px, 100%)" className="record-cards" data-ui="기록 카드 격자" hidden={hidden}>{list.map(render)}</CardGrid>
  return <>
    {grid(rows.slice(0, FIRST))}
    {/* 접힌 것도 그려 둔다: 알림 · 검색이 가리킨 기록이면 스스로 펼친다 */}
    {rest.length > 0 && grid(rest, !showAll)}
    {rest.length > 0 && !showAll && <TextButton sm muted className="record-cards-more" data-ui="기록 나머지" onClick={() => setAll(true)}>{t(`나머지 ${rest.length}개`, `${rest.length} more`)}</TextButton>}
  </>
}
