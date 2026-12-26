import { useRef, useState } from 'react'
import { conceptsApi, topicKey, type ConceptMd } from './api'
import { flash } from './flash'
import { josa, plural, t } from './i18n'

/**
 * 개념노트 제목 (명세 58): 누르면 그 자리에서 고친다(Enter 저장 · Esc 취소). 잠긴 노트는 누를 수 없다.
 * 서버가 옛 제목을 별칭으로 남겨 옛 [[링크]]는 계속 이 노트로 간다.
 * 바꾸기는 도구줄 이름 칸과 같은 길(rename: docs/head 다음 afterConceptRename, 명세 70)로 한다. 바꾸지 못하면 입력 칸을 둔다.
 */
export function ConceptTitle({ note, disabled, rename }: { note: ConceptMd; disabled: boolean; rename: (next: string) => Promise<boolean> }) {
  const [text, setText] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Enter로 저장한 뒤 입력 칸이 닫히며 onBlur가 같은 저장을 한 번 더 부른다. 둘째 요청은 옛 hash라 409(「다른 곳에서 바뀜」)가 되므로 막는다
  const saving = useRef(false)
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
    if (saving.current) return
    saving.current = true
    setBusy(true)
    try { if (await rename(next)) setText(null) } finally { saving.current = false; setBusy(false) }
  }
  return <input className="h-title cn-title-input" data-ui="개념노트 제목" aria-label={t('개념노트 제목', 'Concept note title')} autoFocus value={text} disabled={busy}
    onChange={(e) => setText(e.target.value)} onFocus={(e) => e.target.select()} onClick={(e) => e.stopPropagation()} onBlur={() => void save()}
    onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); void save() } else if (e.key === 'Escape') { e.preventDefault(); setText(null) } }} />
}

/**
 * 제목을 바꾼 뒤 알림 (명세 58): 옛 이름은 별칭으로 남았다고 알리고, 옛 이름을 쓴 라이브러리 개념노트가 있으면 「새 이름으로 바꾸기」를 둔다.
 * 머리줄 제목과 도구줄 이름 칸이 함께 쓴다 (ConceptNotes의 renameTo)
 */
export async function afterConceptRename(id: string, title: string, undo?: RenameUndo): Promise<void> {
  // 파일 이름이 옛 제목과 같으면 [[옛 제목]] 링크는 파일 이름으로 이 노트를 그대로 가리킨다(옵시디언과 같음, 명세 86 PR 3). 고칠 링크가 없다
  const byFile = topicKey(id.split('/').pop() ?? id) === topicKey(title)
  const m = byFile ? null : await conceptsApi.missing(title).catch(() => null)
  const linkers = m?.concepts.filter((c) => c.id !== id) ?? []
  const writable = linkers.filter((c) => !c.locked)
  const kept = t(`제목을 바꿨습니다. 옛 이름 「${title}」${josa(title, '은')} 별칭으로 남겼습니다`, `Renamed. The old title "${title}" stays as an alias`)
  // 고칠 링크가 없으면 알림의 단추는 「되돌리기」: 제목과 별칭을 바꾸기 전 그대로 돌려놓는다 (명세 83 시안)
  if (!writable.length) { flash(kept, undo ? { label: t('되돌리기', 'Undo'), run: () => void undoRename(id, title, undo) } : undefined); return }
  flash(t(`${kept}. 옛 이름을 쓴 링크가 노트 ${linkers.length}개에 있습니다`, `${kept}. ${plural(linkers.length, 'note')} link to the old title`), {
    label: t('새 이름으로 바꾸기', 'Use the new title'),
    run: () => void relink(id, title, Object.fromEntries(linkers.map((c) => [c.id, c.hash]))),
  })
}

/** 이름 바꾸기 되돌리기에 필요한 것: 바꾸기 전 별칭, 되돌린 노트를 받을 곳 */
export interface RenameUndo { aliases: string[]; onRenamed(n: ConceptMd): void }

async function undoRename(id: string, old: string, u: RenameUndo): Promise<void> {
  try {
    // 바꾼 뒤 파일 hash로 되돌린다 (그사이 바뀌었으면 서버가 409로 알린다)
    const now = await conceptsApi.read(id)
    u.onRenamed(await conceptsApi.setTitle(id, old, now.hash, u.aliases))
    flash(t(`제목을 「${old}」${josa(old, '로')} 되돌렸습니다`, `Title restored to "${old}"`))
  } catch (e) { flash(e instanceof Error ? e.message : String(e), undefined, { error: true }) }
}

async function relink(id: string, from: string, notes: Record<string, string>): Promise<void> {
  try {
    const r = await conceptsApi.relink({ from, to: id, notes })
    const msg = t(`노트 ${r.changed.length}개의 링크를 「${r.title}」 노트로 바꿨습니다`, `Changed the links in ${plural(r.changed.length, 'note')} to point to "${r.title}"`)
    const undo = r.undo
    flash(r.locked.length ? `${msg} · ${t(`${r.locked.length}개는 잠겨 그대로`, `${r.locked.length} locked, left as is`)}` : msg,
      undo ? { label: t('되돌리기', 'Undo'), run: () => void conceptsApi.undoRelink(undo).then(() => flash(t('링크를 되돌렸습니다', 'Links restored')), (e: Error) => flash(e.message, undefined, { error: true })) } : undefined)
  } catch (e) { flash((e as Error).message, undefined, { error: true }) }
}
