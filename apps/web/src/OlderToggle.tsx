import { plural, t } from './i18n'
import { TextButton } from './parts/Button'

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
