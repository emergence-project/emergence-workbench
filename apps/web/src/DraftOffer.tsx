import { useEffect, useMemo, useState } from 'react'
import { askConfirm } from './askText'
import type { Autosaver } from './autosave'
import { dropDraft, findDraft, onDrafts, type Draft } from './autosaveDraft'
import { relativeTime } from './format'
import { t } from './i18n'
import { Banner } from './parts/Banner'
import { Button } from './parts/Button'

/**
 * 저장하지 못하고 떠난 글이 이 문서에 남아 있으면 되살릴지 묻는 띠 (저장기를 쓰는 편집기가 모두 같은 것을 쓴다).
 * 저절로 되살리지 않는다: 그사이 파일이 바뀌었을 수 있어 사용자가 고른다. 저장 실패나 충돌을 풀기 전, 그리고 hidden(고치는 중)이면 숨긴다.
 */
export function DraftOffer({ saver, hidden, onRestore }: { saver: Autosaver; hidden?: boolean; onRestore(draft: Draft): unknown }) {
  const [seen, look] = useState(0)
  useEffect(() => onDrafts(() => look((n) => n + 1)), [])
  const { doc, hash } = saver
  const draft = useMemo(() => (doc && hash ? findDraft(doc) : undefined), [doc, hash, seen]) // eslint-disable-line react-hooks/exhaustive-deps -- seen: 초안이 바뀌었다
  // 저장은 됐는데 답만 받지 못한 글: 파일에 이미 있다
  const same = !!draft && saver.state === 'saved' && draft.text === saver.text
  useEffect(() => { if (same) dropDraft(draft.id) }, [same, draft])
  if (!draft || same || hidden || saver.state === 'conflict' || saver.state === 'error') return null
  // 지금 적던 글이 있으면 먼저 저장한다. 저장하지 못하면 되살리지 않는다 (그 글을 덮으므로)
  const restore = async () => { if (!saver.pending || await saver.flush()) await onRestore(draft) }
  const discard = async () => {
    if (await askConfirm({ title: t('저장하지 못한 글을 버릴까요?', 'Discard the unsaved text?'), hint: t('되돌릴 수 없습니다. 파일은 그대로입니다.', 'This cannot be undone. The file stays as it is.'), ok: t('버리기', 'Discard'), danger: true })) dropDraft(draft.id)
  }
  return (
    <Banner role="status" data-ui="저장하지 못한 글">
      {t(`저장하지 못한 글이 이 브라우저에 남아 있습니다 (${relativeTime(draft.at)}).`, `Text that was not saved is kept in this browser (${relativeTime(draft.at)}).`)}
      {draft.hash !== hash && ` ${t('그 뒤에 파일이 바뀌어, 복원한 글은 화면에만 보이고 파일에 저장하지 않습니다.', 'The file changed after that, so the restored text shows on screen only and is not saved to the file.')}`}
      <span className="sp" />
      <Button sm data-ui="남은 글 복원" onClick={() => void restore()}>{t('복원', 'Restore')}</Button>
      <Button sm data-ui="남은 글 버리기" onClick={() => void discard()}>{t('버리기', 'Discard')}</Button>
    </Banner>
  )
}
