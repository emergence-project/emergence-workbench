import type { EditTarget } from './api'
import { askConfirm } from './askText'
import { flash } from './flash'
import { dropHunkDraft, useLeftDrafts, type HunkDraft } from './hunkEdit'
import { t } from './i18n'
import { Banner } from './parts/Banner'
import { Button } from './parts/Button'

/**
 * 수정 검토에서 적던 글 가운데 이을 변경사항을 하나로 정하지 못한 것 (hunkEdit.ts). 다른 곳에 말없이 붙이거나 지우지 않고, 복사하거나 버리게 한다.
 * match: 이 화면이 맡은 노트인지. open: 아직 검토할 것이 있는 노트의 key
 */
export function LeftDrafts({ match, open }: { match(tg: EditTarget): boolean; open: readonly string[] }) {
  const left = useLeftDrafts(match, open)
  const copy = (d: HunkDraft) => void navigator.clipboard.writeText(d.text).then(() => flash(t('적던 글을 복사했습니다', 'Copied your text')), (e: Error) => flash(e.message, undefined, { error: true }))
  const discard = async (d: HunkDraft) => {
    if (await askConfirm({ title: t('적던 글을 버릴까요?', 'Discard your text?'), hint: t('되돌릴 수 없습니다. 노트는 그대로입니다.', 'This cannot be undone. The note stays as it is.'), ok: t('버리기', 'Discard'), danger: true })) dropHunkDraft(d.id)
  }
  return left.map((d) => (
    <div key={d.id} className="ae-left" data-ui="남은 검토 글" data-ui-item={d.title}>
      <Banner role="status">
        <span>{t(`「${d.title}」에 적던 글이 남아 있습니다. 그 변경사항이 이미 정해졌거나 어느 것인지 알 수 없습니다.`, `Text you were writing in "${d.title}" is kept. Its change was already decided, or it is unclear which one it was.`)}</span>
        <span className="sp" />
        <Button sm onClick={() => copy(d)}>{t('복사', 'Copy')}</Button>
        <Button sm onClick={() => void discard(d)}>{t('버리기', 'Discard')}</Button>
      </Banner>
      <pre className="ae-text">{d.text}</pre>
    </div>
  ))
}
