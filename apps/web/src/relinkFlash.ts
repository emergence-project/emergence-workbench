import type { ConceptRelinked } from '@rw/core/contract/concepts'
import { conceptsApi } from './api'
import { flash } from './flash'
import { josa, plural, t } from './i18n'

/**
 * 「링크를 이 노트로」 · 「링크를 새 이름으로」의 결과 알림 (없는 개념노트 화면과 이름 바꾼 알림이 함께 쓴다).
 * 바꾼 노트가 있으면 알림의 「되돌리기」로 바꾸기 전 글로 돌린다. after는 바꾸거나 되돌린 뒤 화면을 다시 읽는 일.
 */
export function flashRelinked(r: ConceptRelinked, after: () => void): void {
  const n = r.changed.length
  const parts = [r.failed.length ? t(`${n}개 바뀜 · ${r.failed.length}개 실패`, `${n} changed · ${r.failed.length} failed`) : t(`노트 ${n}개의 링크를 [[${r.title}]]${josa(r.title, '로')} 바꿨습니다`, `Changed the links in ${plural(n, 'note')} to [[${r.title}]]`)]
  if (r.locked.length) parts.push(t(`${r.locked.length}개는 잠겨 그대로`, `${r.locked.length} locked, left as is`))
  if (r.unchanged.length) parts.push(t(`${r.unchanged.length}개는 바꿀 링크가 없음(코드 안 등)`, `${r.unchanged.length} had no link to change (inside code etc.)`))
  const undo = r.undo
  flash(parts.join(' · '), undo ? { label: t('되돌리기', 'Undo'), run: () => void undoRelinked(undo, after) } : undefined, r.failed.length ? { error: true } : undefined)
}

async function undoRelinked(token: string, after: () => void): Promise<void> {
  try {
    const u = await conceptsApi.undoRelink(token)
    after()
    flash([t(`노트 ${u.restored.length}개를 되돌렸습니다`, `Restored ${plural(u.restored.length, 'note')}`),
      u.skipped.length && t(`${u.skipped.length}개는 그 사이 또 바뀌어 그대로`, `${u.skipped.length} changed again since, left as is`),
      u.failed.length && t(`${u.failed.length}개 실패`, `${u.failed.length} failed`)].filter(Boolean).join(' · '), undefined, u.skipped.length || u.failed.length ? { error: true } : undefined)
  } catch (e) { flash(e instanceof Error ? e.message : String(e), undefined, { error: true }) }
}
