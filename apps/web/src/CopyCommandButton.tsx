import { t } from './i18n'
import { Button } from './parts/Button'

/** `tip`: 가리키면 복사할 명령을 보인다 (설정 › 에이전트의 연결 줄은 명령을 화면에 늘어놓지 않는다, 11/29) */
/** `label`: 같은 「명령 복사」가 여럿인 화면에서 무엇의 명령인지 (화면 읽기 프로그램용 이름). 클립보드가 없는 곳(사설 주소의 http 등)에서도 명령을 알림에 보인다 */
export function CopyCommandButton({ text, onSaved, tip, label }: { text: string; onSaved(m: string): void; tip?: boolean; label?: string }) {
  const failed = () => onSaved(t(`복사하지 못했습니다: ${text}`, `Could not copy: ${text}`))
  const copy = () => {
    try { void navigator.clipboard.writeText(text).then(() => onSaved(t('복사했습니다. 터미널에 붙여 넣으세요', 'Copied. Paste it in the terminal')), failed) } catch { failed() }
  }
  return <Button className={tip ? 'tip-wrap tip-end' : undefined} data-tip={tip ? text : undefined} aria-label={label} onClick={copy}>{t('명령 복사', 'Copy command')}</Button>
}
