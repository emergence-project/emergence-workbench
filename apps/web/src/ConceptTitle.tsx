import { useState } from 'react'
import { conceptsApi, topicKey, type ConceptMd } from './api'
import { flash } from './flash'
import { josa, plural, t } from './i18n'

/**
 * 개념노트 제목 (명세 58): 누르면 그 자리에서 고친다(Enter 저장 · Esc 취소). 잠긴 노트는 누를 수 없다.
 * 서버가 옛 제목을 별칭으로 남겨 옛 [[링크]]는 계속 이 노트로 간다.
 * 옛 이름을 쓴 라이브러리 개념노트가 있으면 알림에 「새 이름으로 바꾸기」를 두고, 바꾼 뒤에는 「되돌리기」를 둔다(「링크를 이 노트로」와 같은 서버 길).
 */
export function ConceptTitle({ id, note, disabled, onRenamed }: { id: string; note: ConceptMd; disabled: boolean; onRenamed: (n: ConceptMd) => void }) {
  const [text, setText] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const title = note.meta.title
  const canEdit = !disabled && !note.meta.locked
  if (text === null) {
    return <h1 className={`h-title${canEdit ? ' cn-title-edit' : ''}`} data-ui="개념노트 제목"
      title={canEdit ? t('눌러서 제목 바꾸기 (옛 제목은 별칭으로 남습니다)', 'Click to rename (the old title stays as an alias)') : undefined}
      onClick={canEdit ? (e) => { e.stopPropagation(); setText(title) } : undefined}>{title}</h1>
  }
  const save = async () => {
    const next = (text ?? '').trim()
    if (!next || next === title) { setText(null); return }
    setBusy(true)
    try {
      const n = await conceptsApi.setTitle(id, next, note.hash)
      setText(null); onRenamed(n)
      // 파일 이름이 옛 제목과 같으면 [[옛 제목]] 링크는 파일 이름으로 이 노트를 그대로 가리킨다(옵시디언과 같음, 명세 86 PR 3). 고칠 링크가 없다
      const byFile = topicKey(id.split('/').pop() ?? id) === topicKey(title)
      const m = byFile ? null : await conceptsApi.missing(title).catch(() => null)
      const linkers = m?.concepts.filter((c) => c.id !== id) ?? []
      const writable = linkers.filter((c) => !c.locked)
      const kept = t(`제목을 바꿨습니다. 옛 이름 「${title}」은 별칭으로 남겼습니다`, `Renamed. The old title "${title}" stays as an alias`)
      // 고칠 링크가 없으면 알림의 단추는 「되돌리기」: 제목과 별칭을 바꾸기 전 그대로 돌려놓는다 (명세 83 시안)
      if (!writable.length) { flash(kept, { label: t('되돌리기', 'Undo'), run: () => void undoRename(title, note.meta.aliases, n.hash) }); return }
      flash(t(`${kept}. 옛 이름을 쓴 링크가 노트 ${linkers.length}개에 있습니다`, `${kept}. ${plural(linkers.length, 'note')} link to the old title`), {
        label: t('새 이름으로 바꾸기', 'Use the new title'),
        run: () => void relink(title, Object.fromEntries(linkers.map((c) => [c.id, c.hash]))),
      })
    } catch (e) { flash((e as Error).message, undefined, { error: true }) } finally { setBusy(false) }
  }
  const undoRename = async (old: string, aliases: string[], hash: string) => {
    try {
      onRenamed(await conceptsApi.setTitle(id, old, hash, aliases))
      flash(t(`제목을 「${old}」${josa(old, '로')} 되돌렸습니다`, `Title restored to "${old}"`))
    } catch (e) { flash(e instanceof Error ? e.message : String(e), undefined, { error: true }) }
  }
  const relink = async (from: string, notes: Record<string, string>) => {
    try {
      const r = await conceptsApi.relink({ from, to: id, notes })
      const msg = t(`노트 ${r.changed.length}개의 링크를 「${r.title}」 노트로 바꿨습니다`, `Changed the links in ${plural(r.changed.length, 'note')} to point to "${r.title}"`)
      const undo = r.undo
      flash(r.locked.length ? `${msg} · ${t(`${r.locked.length}개는 잠겨 그대로`, `${r.locked.length} locked, left as is`)}` : msg,
        undo ? { label: t('되돌리기', 'Undo'), run: () => void conceptsApi.undoRelink(undo).then(() => flash(t('링크를 되돌렸습니다', 'Links restored')), (e: Error) => flash(e.message, undefined, { error: true })) } : undefined)
    } catch (e) { flash((e as Error).message, undefined, { error: true }) }
  }
  return <input className="h-title cn-title-input" data-ui="개념노트 제목" aria-label={t('개념노트 제목', 'Concept note title')} autoFocus value={text} disabled={busy}
    onChange={(e) => setText(e.target.value)} onFocus={(e) => e.target.select()} onClick={(e) => e.stopPropagation()} onBlur={() => void save()}
    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void save() } else if (e.key === 'Escape') { e.preventDefault(); setText(null) } }} />
}
