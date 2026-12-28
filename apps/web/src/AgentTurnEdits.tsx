/**
 * 끝난 차례에 고친 파일 (앱 고치기 대화, 12/26 사용자 결정 「ㄴ」로 통일): 답 아래 「ㄴ 변경사항 n +n −n ›」 한 줄, 누르면 파일마다 한 줄.
 * 피드백 화면의 대화 · 기록 카드와 같은 부품(CardThread)이다. 어느 줄을 모으는지는 WorkLog.tsx의 chatLog
 */
import { useState, type ReactNode } from 'react'
import { openChangeFile } from './AgentChanges'
import { Delta } from './AgentChatParts'
import { TurnNotes } from './AgentTurnNotes'
import type { Chat } from './api'
import { plural, t } from './i18n'
import { TextButton } from './parts/Button'
import { CardThread } from './parts/Card'
import type { TurnEdit, TurnNote } from './WorkLog'

export function TurnEdits({ chatId, edits, onChanges, start = false }: { chatId: string; edits: TurnEdit[]; onChanges?(): void; start?: boolean }) {
  const [open, setOpen] = useState(start)
  const title = t(`변경사항 ${edits.length}`, plural(edits.length, 'changed file'))
  const sum = <Delta added={edits.reduce((n, e) => n + e.added, 0)} removed={edits.reduce((n, e) => n + e.removed, 0)} />
  return (
    <div className="kcard-thread-row" data-ui="차례의 변경사항">
      {open
        ? <>
          <div className="kcard-thread-head">{title} {sum} <TextButton type="button" aria-expanded onClick={() => setOpen(false)}>{t('접기', 'Collapse')} ‹</TextButton></div>
          {edits.map((e) => (
            <div key={e.file} className="kcard-thread-say ac-edit-line">
              <span className="mono ac-file" title={e.file}>{e.file}</span>
              <Delta added={e.added} removed={e.removed} />
              {onChanges && <TextButton sm className="ac-edit-go" data-ui="바뀐 곳 보기" onClick={() => { openChangeFile(chatId, e.file); onChanges() }}>{t('변경사항 보기', 'View changes')}</TextButton>}
            </div>
          ))}
        </>
        : <button type="button" className="kcard-thread-line" aria-expanded={false} onClick={() => setOpen(true)}>{title} {sum} ›</button>}
    </div>
  )
}

/** 답(또는 끊긴 차례의 안내) 아래 「ㄴ」 줄들: 정보 줄(info)이 있으면 첫째로 늘 보이고, 고친 것은 그 아래에서 접고 펼친다 (12/28 「ㄴ」 규칙, 디자인 문서 「카드 틀」) */
export function TurnThread({ chat, work, info, onChanges }: { chat: Pick<Chat, 'id' | 'rid'>; work: { edits?: TurnEdit[]; notes?: TurnNote[] }; info?: ReactNode; onChanges?(): void }) {
  if (!info && !work.edits && !work.notes) return null
  return (
    <CardThread className="ac-thread" data-ui="답 아래 줄">
      {info && <div className="kcard-thread-row ac-answer-foot">{info}</div>}
      {work.notes && <TurnNotes rid={chat.rid} notes={work.notes} />}
      {work.edits && <TurnEdits chatId={chat.id} edits={work.edits} onChanges={onChanges} />}
    </CardThread>
  )
}
