// 연 운영 문서 (명세 158): 제목 아래 한 줄(마지막에 고친 이와 때 · 버전 기록)과 ⋯의 옮기기 · 삭제
import { docRoute, useDocFolderActions } from './docFolderActions'
import { lastChangeText } from './DocInfo'
import { t } from './i18n'
import { setNoteHistory } from './NoteHistory'
import type { ToolbarItem } from './NoteToolbar'
import { isOperatingDoc, useOperatingDocs } from './operatingDocs'
import type { OperatingDocRow } from './api'
import { TextButton } from './parts/Button'

/** 운영 문서면 그 줄과 메뉴, 아니면 null. beforeLeave: 옮기거나 지우기 전에 고치던 글을 저장한다 */
export function useOperatingDoc(rid: string, file: string, beforeLeave: () => Promise<boolean>): { row: OperatingDocRow; title: string; menu: ToolbarItem[] } | null {
  const act = useDocFolderActions(rid), row = useOperatingDocs(rid, isOperatingDoc(file)).data?.docs.find((d) => d.file === file)
  if (!row) return null
  const saved = (job: () => Promise<unknown>) => () => void (async () => { if (await beforeLeave()) await job() })()
  return { row, title: row.title, menu: row.locked ? [] : [
    { label: t('지침으로 옮기기', 'Move to guidance'), ui: '지침으로 옮기기', tip: t('옮기면 승인해야 바뀝니다', 'After the move it changes only with your approval'), onClick: saved(() => act.switchDoc(row, 'rules')) },
    { label: t('삭제', 'Delete'), ui: '운영 문서 지우기', danger: true, tip: t('15일 보관 뒤 지웁니다', 'Kept for 15 days, then deleted'), onClick: saved(() => act.removeDoc(file, row.title)) },
  ] }
}

export const OperatingLine = ({ row }: { row: OperatingDocRow }) => <p className="muted tn-line" data-ui="운영 문서 고친 때">
  <span>{lastChangeText(row.last) ?? t('아직 남긴 버전이 없습니다', 'No saved version yet')}</span>
  <TextButton muted type="button" data-ui="운영 문서 버전 기록" onClick={() => setNoteHistory(true)}>{t('버전 기록', 'Version history')} ›</TextButton>
</p>
