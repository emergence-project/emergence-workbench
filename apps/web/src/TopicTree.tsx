import { useEffect, useRef, useState, type DragEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ConflictError, LIMITS, notesApi, type NoteRow } from './api'
import { askText } from './askText'
import { josa, eulReul, t } from './i18n'
import { Icon } from './icons'
import { LOOSE_NOTES_LABEL, LOOSE_TOPIC_ID } from './noteKinds'
import { IconButton } from './parts/Button'
import { useTopicsOverview } from './projectQueries'
import { qk } from './queries'
import { go } from './router'
import { topicsAfterMove } from './topicNotes'

/**
 * 왼쪽 목차에서 주제를 다루는 일 (명세 156 PR 1): ＋로 만들기, 이름을 제자리에서 고치기, 노트를 다른 주제로 끌어 옮기기.
 * 저장은 주제 화면 · 노트 정보와 같은 길(주제 만들기 · 수정 · 노트의 주제 바꾸기)을 그대로 쓴다.
 */
export function useTopicTree(rid: string, onChanged: () => void, onSaved: (m: string) => void) {
  const api = notesApi(rid)
  const client = useQueryClient()
  const data = useTopicsOverview(rid).data
  const done = (m: string) => { void client.invalidateQueries({ queryKey: qk.topicsOverview(rid) }); onChanged(); onSaved(m) }
  const fail = (e: unknown) => onSaved(e instanceof ConflictError ? t('다른 곳에서 파일이 바뀌어 고치지 않았습니다. 다시 해 보세요.', 'The file changed elsewhere, so nothing was changed. Try again.') : e instanceof Error ? e.message : String(e))

  const create = async () => {
    if (!data) return
    const title = (await askText({ title: t('새 주제', 'New topic'), label: t('이름', 'Name'), placeholder: t('예: Kempe 사슬', 'e.g. Kempe chains'), hint: t(`${LIMITS.title}자까지. 설명과 카드 미리보기는 주제 화면의 연필로 적습니다.`, `Up to ${LIMITS.title} characters. Add a description and card preview with the pencil on the topic screen.`), ok: t('만들기', 'Create') }))?.trim()
    if (!title) return
    try {
      const { topic } = await api.createTopic({ title: title.slice(0, LIMITS.title) }, data.hash)
      done(t(`주제 "${topic.title}"${eulReul(topic.title)} 만들었습니다`, `Created topic "${topic.title}"`))
      go({ page: 'topic', rid, tid: topic.id })
    } catch (e) { fail(e) }
  }
  /** 됐으면 true. 못 바꾸면 입력란과 적던 이름을 남긴다 */
  const rename = async (id: string, title: string): Promise<boolean> => {
    if (!data) return false
    try {
      await api.patchTopic(id, { title }, data.hash)
      done(t(`주제 이름을 "${title}"${josa(title, '로')} 바꿨습니다`, `Renamed the topic to "${title}"`))
      return true
    } catch (e) { fail(e); return false }
  }

  // 끌기: 어느 주제의 줄에서 끌었는지도 기억한다 (노트 하나가 여러 주제에 들 수 있다)
  const [drag, setDrag] = useState<{ note: NoteRow; from: string } | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const end = () => { setDrag(null); setOver(null) }
  const move = async (note: NoteRow, from: string, to: string) => {
    const name = to === LOOSE_TOPIC_ID ? LOOSE_NOTES_LABEL : data?.topics.find((x) => x.id === to)?.title ?? to
    try {
      await api.setHead(note.file, { topics: topicsAfterMove(note.topics, from, to), ...(to === LOOSE_TOPIC_ID && note.task && { task: null }) }, note.hash)
      done(t(`"${note.title}"${eulReul(note.title)} "${name}"${josa(name, '로')} 옮겼습니다`, `Moved "${note.title}" to "${name}"`))
    } catch (e) { fail(e) }
  }
  const dragProps = (note: NoteRow, from: string) => ({
    draggable: true,
    onDragStart: (e: DragEvent) => { e.dataTransfer.effectAllowed = 'copyMove'; e.dataTransfer.setData('text/plain', note.file); setDrag({ note, from }) },
    onDragEnd: end,
  })
  const canDrop = (g: string) => !!drag && drag.from !== g
  const dropProps = (g: string) => ({
    onDragOver: (e: DragEvent) => { if (!canDrop(g)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (over !== g) setOver(g) },
    onDragLeave: (e: DragEvent) => { if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setOver((x) => (x === g ? null : x)) },
    onDrop: (e: DragEvent) => { if (!drag || !canDrop(g)) return; e.preventDefault(); const d = drag; end(); void move(d.note, d.from, g) },
  })
  return { ready: !!data, create, rename, dragProps, dropProps, over }
}

/** 목록의 이름 자리에 열리는 입력란 (목차의 주제, 「규칙과 운영」의 글과 폴더): Enter나 다른 곳 누르기로 저장, Esc로 취소 */
export function TopicNameInput({ title, ui = '주제 이름 입력', label = t('주제 이름', 'Topic name'), onSave, onClose }: { title: string; ui?: string; label?: string; onSave(next: string): Promise<boolean>; onClose(): void }) {
  const [text, setText] = useState(title)
  const [busy, setBusy] = useState(false)
  // Enter로 저장한 뒤 입력란이 닫히며 onBlur가 같은 저장을 한 번 더 부르지 않게
  const saving = useRef(false)
  const live = useRef(true)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  const save = async () => {
    const next = text.trim()
    if (saving.current) return
    if (!next || next === title) { onClose(); return }
    saving.current = true
    setBusy(true)
    const ok = await onSave(next)
    saving.current = false
    if (!live.current) return
    setBusy(false)
    if (ok) onClose()
  }
  return <input className="ac-title-input" data-ui={ui} aria-label={label} autoFocus maxLength={LIMITS.title} value={text} disabled={busy}
    onChange={(e) => setText(e.target.value)} onFocus={(e) => e.target.select()} onBlur={() => void save()}
    onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); void save() } else if (e.key === 'Escape') { e.preventDefault(); saving.current = true; onClose() } }} />
}

/** 주제 줄 끝의 연필 (가리키거나 키보드로 고를 때 보인다) */
export const TopicRenameButton = ({ title, onClick }: { title: string; onClick(): void }) => (
  <span className="tree-actions hover-actions"><IconButton sm muted data-ui="주제 이름 고치기" title={t('이름 수정', 'Rename')} aria-label={t(`이름 수정: ${title}`, `Rename: ${title}`)} onClick={onClick}>{Icon.pencil}</IconButton></span>
)
