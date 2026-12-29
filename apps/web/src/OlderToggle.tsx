import { plural, t } from './i18n'
import { TextButton } from './parts/Button'
import type { Chat } from './api'

/**
 * 피드백 화면 대화의 「이전 n개 ›」 · 「이전 n개 접기」 줄 (12/23 #1525). 주고받은 기록(FeedbackTalk)과
 * 자동 처리를 켠 항목의 맡은 대화(ChatView fold, 12/25)가 같은 줄을 쓴다. 모양은 styles/feedback.css `.fbt-older`
 */
export function OlderToggle({ n, open, onToggle }: { n: number; open: boolean; onToggle(): void }) {
  return (
    <li className="fbt-older">
      <TextButton type="button" data-ui="이전 주고받음" aria-expanded={open} onClick={onToggle}>
        {open ? t(`이전 ${n}개 접기`, `Collapse ${plural(n, 'earlier message')}`) : <>{t(`이전 ${n}개`, plural(n, 'earlier message'))} ›</>}
      </TextButton>
    </li>
  )
}

/** 긴 대화의 맨 위: 잘려 따로 저장한 앞줄을 펴고 접는 줄. 저장하기 전(12/26)에 지운 줄은 되살리지 못하니 그렇다고 알린다 (저장한 줄이 있으면 편 뒤에) */
export function PastHead({ chat: { trimmed = 0, older = 0 }, open, error, onToggle }: { chat: Pick<Chat, 'trimmed' | 'older'>; open: boolean; error?: string; onToggle(): void }) {
  const lost = trimmed - older
  return <>
    {older > 0 && <OlderToggle n={older} open={open} onToggle={onToggle} />}
    {error && <li className="ac-note error-text">{error}</li>}
    {lost > 0 && (open || !older) && <li className="ac-note muted">{t(`오래된 앞 줄 ${lost}개는 저장하지 않고 지워 볼 수 없습니다`, `${plural(lost, 'older line')} ${lost === 1 ? 'was' : 'were'} removed without being saved`)}</li>}
  </>
}
