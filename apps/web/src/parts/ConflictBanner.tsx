// 저장이 충돌해 멈췄을 때의 띠: 편집기마다 같은 말과 같은 단추를 쓴다 (비교해서 병합 · 고친 글 복사 · 파일 다시 읽기)
import { copyText } from '../clipboard'
import { flash } from '../flash'
import { t } from '../i18n'
import { Banner } from './Banner'
import { Button } from './Button'

export interface Conflict {
  /** 병합 창을 연다. 처음 글을 모르면 없다 (textMerge.ts) */
  merge?: () => void
  /** 내 초안 */
  text(): string
  /** 고친 글을 버리고 파일을 다시 읽는다. 머리줄에 그 단추가 있으면 뺀다 */
  reload?(): void
}

export const copyDraft = (text: string) => void copyText(text).then((ok) => (ok ? flash(t('고친 글을 복사했습니다', 'Copied your text')) : flash(t('복사하지 못했습니다', 'Could not copy'), undefined, { error: true })))

export function ConflictBanner({ ui = '저장 충돌 안내', c }: { ui?: string; c: Conflict }) {
  return <Banner danger className="conflict" data-ui={ui}>
    <span>{t('다른 곳(에이전트나 다른 편집기)에서 이 파일이 바뀌어 저장을 멈췄습니다. 고친 글은 그대로 있습니다.', 'Saving stopped because this file changed elsewhere (an agent or another editor). Your edits are still here.')}</span>
    {c.merge && <Button sm data-ui="비교해서 병합" onClick={() => c.merge?.()}>{t('비교해서 병합', 'Compare and merge')}</Button>}
    <Button sm onClick={() => copyDraft(c.text())}>{t('고친 글 복사', 'Copy my text')}</Button>
    {c.reload && <Button sm title={t('이 화면에서 저장하지 않은 수정을 버리고 파일을 다시 읽습니다', 'Discard unsaved edits on this screen and reload the file')} onClick={c.reload}>{t('파일 다시 읽기', 'Reload file')}</Button>}
  </Banner>
}
