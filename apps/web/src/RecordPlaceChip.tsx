import type { RecordFile } from './api'
import { fileChipClass, FileMark } from './fileIcons'
import { t } from './i18n'
import { recordTitleLabel } from './recordLabels'

/** 기록이 달린 노트로 가는 링크 칩 (12/26 사용자 「노트 링크」): 글 속 문서 칩과 같은 부품. 기호가 노트임을 보이므로 이름의 앞말 「노트」는 뺀다 */
export function RecordPlaceChip({ file, onOpen }: { file: Pick<RecordFile, 'title' | 'source'>; onOpen(): void }) {
  const path = file.source?.includes('.') ? file.source : 'note.md', name = recordTitleLabel(file.title).replace(/^(노트 |Note: )/, '')
  return <button type="button" className={`memo-path ${fileChipClass(path)} record-place-chip`} data-ui="기록이 달린 곳 열기" title={t(`${name} 열기`, `Open ${name}`)} onClick={onOpen}><FileMark path={path} />{name}</button>
}
