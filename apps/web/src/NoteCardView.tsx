import { researchApi, type NoteRow } from './api'
import { CardStar, cardTime, TitleText } from './cardParts'
import { DocCard, readTextHead } from './DocCard'
import { statusLabel } from './format'
import { LOOSE_NOTES_LABEL, noteKindLabel } from './noteKinds'
import { t } from './i18n'

/**
 * 노트 카드 (11/30 피드백 「노트/문서/논문 카드 디자인 통일」 안 A, 문서 카드 `.doc-card` 한 모양):
 * 위는 노트 원문 앞부분을 옅게(화면에 들어올 때 앞 8KB만 읽는다), 아래는 제목 한 줄과 ☆, 속성 한 줄(상태 점 · 이름 · 성격 · 최근 시각).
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
  const topics = row.topics.flatMap((id) => { const name = topicTitle(id); return name ? [name] : [] })
  const resume = row.status === 'blocked' || row.status === 'stopped' ? row.resume : undefined
  const tip = [
    `${t('주제', 'Topics')}: ${topics.length ? topics.join(', ') : LOOSE_NOTES_LABEL}`,
    resume && `${t('다시 열 조건', 'Reopen when')}: ${resume}`,
    row.description,
  ].filter(Boolean).join('\n')
  return (
    <DocCard ui="노트 카드" item={row.title} onOpen={onOpen}
      preview={{ key: `note:${rid}:${row.file}:${row.mtime}`, load: () => readTextHead(researchApi(rid).repoFileRawUrl(row.file)), format: row.format }}
      title={<TitleText text={row.title} />} titleTip={row.title} aside={<CardStar on={row.star} onToggle={onStar} name={row.title} />}
      metaTip={tip}
      meta={<>
        <span className="kc-state"><span className={`g ${row.status}`} role="img" aria-label={statusLabel(row.status)} /><span className="g-name">{statusLabel(row.status)}</span></span>
        <span className="doc-card-fill" title={row.kindAuto ? t('폴더에서 정한 성격입니다', 'Kind set from the folder') : undefined}>· {noteKindLabel(row.kind)}</span>
        <span>· {cardTime(row.mtime)}</span>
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
