/**
 * 제안 카드의 「의견 쓰기」 (12/28 피드백 02:21, 사용자가 승인한 시안): 단추 줄 위에 입력란을 연다.
 * ↑는 의견만 보내고(바뀌는 것 없이 카드는 닫힘), 입력란을 연 채 답을 누르면 의견도 그 답과 함께 간다.
 * 닫으면 적던 글은 남고 보내지 않는다. 지침 제안 카드와 프로젝트 정보 카드가 함께 쓴다
 */
import { useState, type ReactNode } from 'react'
import { t } from './i18n'
import { useKept } from './keptEdit'
import { ComposeBox } from './parts/Conversation'

/** scope = 적던 의견을 둘 이름 (askScope), hint = 입력란 아래 안내 한 줄, send = 의견만 보내기 */
export function useOpinion({ scope, busy, hint, send }: { scope: string; busy: boolean; hint: string; send(note: string): void }): { note?: string; box: ReactNode; choice: { label: string; ui: string; left: true; run(): void } } {
  const [text, setText] = useKept(scope, 'opinion', '')
  const [open, setOpen] = useState(!!text)
  const note = open ? text.trim() : ''
  return {
    ...(note && { note }),
    box: open && (
      <div className="ac-opinion">
        <ComposeBox focus value={text} onChange={setText} placeholder={t('의견을 씁니다', 'Write a comment')} ui="카드 의견" fieldUi="카드 의견 글" maxLength={4000}
          send={{ onSend: () => send(note), disabled: busy || !note, tip: t('의견만 보내기 (⌘↵)', 'Send only the comment (⌘↵)'), ui: '의견만 보내기' }} />
        <p className="muted ac-guide-hint">{hint}</p>
      </div>
    ),
    choice: { label: open ? t('의견 닫기', 'Close comment') : t('의견 쓰기', 'Write a comment'), ui: '의견 쓰기', left: true, run: () => setOpen(!open) },
  }
}
