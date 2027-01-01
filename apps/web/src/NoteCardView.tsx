import { useQuery } from '@tanstack/react-query'
import { researchApi, type NoteRow } from './api'
import { CardStar, cardDay, cardTime, TitleText } from './parts/cardParts'
import { DocCard, readTextHead } from './DocCard'
import { statusLabel } from './format'
import { LeanTag, useLean } from './LeanTag'
import { ReviewIcon, reviewLabel } from './noteInfoParts'
import { Tag } from './parts/Tag'
import { noTopicLabel, noteKindLabel } from './noteKinds'
import { qk } from './queries'
import { t } from './i18n'

/**
 * 노트 카드 (11/30 피드백 「노트/문서/논문 카드 디자인 통일」 안 A, 문서 카드 `.doc-card` 한 모양):
 * 위는 노트를 열었을 때의 모습을 줄여서 옅게(Markdown 노트는 앞 8KB를 읽어 읽기 화면처럼 그리고, LaTeX 노트는 컴파일된 PDF가 있으면 첫 쪽 · 없으면 원문 글), 아래는 제목 한 줄과 ☆, 속성 한 줄(상태 점 · 이름 · 성격 · 최근 시각, 확인한 노트는 ✓와 확인한 날).
 * 든 주제 · 설명 · 멈춘 노트의 다시 열 조건은 속성 줄에 마우스를 올리면 보인다. 다음 할 일은 두지 않는다.
 * 주제 화면과 프로젝트 첫 화면의 "노트" 섹션(최근 손댄 노트)이 같이 쓴다.
 */
export function NoteCardView({ rid, row, topicTitle, onOpen, onStar }: {
  rid: string
  row: NoteRow
  /** 주제 id → 이름 (없는 id는 빼고, 주제가 없으면 "노트들") */
  topicTitle(id: string): string | undefined
  onOpen(): void
  onStar?(): void
}) {
  // LaTeX 노트는 컴파일된 PDF가 있으면 그 첫 쪽 (원고 목록은 프로젝트 화면이 이미 받아 둔 캐시와 같은 키)
  const manuscripts = useQuery({ queryKey: qk.manuscripts(rid), queryFn: () => researchApi(rid).manuscripts(), enabled: row.format === 'tex' && row.ms !== undefined }).data
  const pdf = row.format === 'tex' && row.ms !== undefined && manuscripts?.find((m) => m.key === row.ms)?.hasPdf ? researchApi(rid).manuscriptPdfUrl(Math.round(row.mtime), row.ms) : undefined
  // 기댄 글이 바뀐 정본은 확인한 날의 자리에 그 태그를 (명세 156 C23)
  const lean = useLean(rid, row)
  const topics = row.topics.flatMap((id) => { const name = topicTitle(id); return name ? [name] : [] })
  const resume = row.status === 'blocked' || row.status === 'stopped' ? row.resume : undefined
  const warned = !!lean || row.review === 'changed'
  const tip = [
    warned && `${t('성격', 'Kind')}: ${noteKindLabel(row.kind)}`,
    `${t('주제', 'Topics')}: ${topics.length ? topics.join(', ') : noTopicLabel(row)}`,
    resume && `${t('다시 열 조건', 'Reopen when')}: ${resume}`,
    row.description,
  ].filter(Boolean).join('\n')
  return (
    <DocCard ui="노트 카드" item={row.title} onOpen={onOpen}
      preview={{ key: `note:${rid}:${row.file}:${row.mtime}`, load: () => readTextHead(researchApi(rid).repoFileRawUrl(row.file)), format: row.format, numbered: true, ...(pdf && { pdf }) }}
      title={<TitleText text={row.title} />} titleTip={row.title} aside={<CardStar on={row.star} onToggle={onStar} name={row.title} />}
      metaTip={tip}
      meta={<>
        <span className="kc-state"><span className={`g ${row.status}`} role="img" aria-label={statusLabel(row.status)} /><span className="g-name">{statusLabel(row.status)}</span></span>
        {/* 주의 태그가 있으면 자리가 모자라 성격은 풍선말로 */}
        {!warned && <span className="kcard-fill" title={row.kindAuto ? t('폴더에서 정한 성격입니다', 'Kind set from the folder') : undefined}>{noteKindLabel(row.kind)}</span>}
        {/* 확인한 노트(정본)는 고친 때의 자리에 ✓와 확인한 날을, 확인한 뒤 바뀐 노트는 주의 태그를 (명세 156). 확인 전에는 표시가 없다 (Q15) */}
        {row.review === 'ok' ? <span className="kcard-when" data-ui="확인한 날" title={lean ? row.reviewedAt && t(`확인한 날 ${cardDay(row.reviewedAt)}`, `Reviewed on ${cardDay(row.reviewedAt)}`) : reviewLabel('ok')}><ReviewIcon review="ok" />{lean ? <LeanTag rid={rid} changed={lean} /> : row.reviewedAt && ` ${cardDay(row.reviewedAt)}`}</span>
          : row.review === 'changed' ? <span data-ui="확인 뒤 고침" title={t('확인한 뒤 본문이 바뀌었습니다. 다시 확인해 주세요', 'The text changed after your review. Please review it again')}><Tag caution>{reviewLabel('changed')}</Tag></span>
            : <span className="kcard-when" title={cardTime(row.mtime)}>{cardTime(row.mtime).split(' ')[0]}</span>}
      </>} />
  )
}

/** 카드 줄 끝의 점선 빈 카드 (＋ 와 이름): "노트 만들기" · "주제 만들기" */
export function NewCard({ label, shape, onClick, ui }: { label: string; shape: 'note' | 'topic'; onClick(): void; ui: string }) {
  return (
    <button type="button" className={`kc-new add-card ${shape}`} data-ui={ui} onClick={onClick}>
      <span className="kc-new-plus" aria-hidden>＋</span><span>{label}</span>
    </button>
  )
}
