import { appAddressOf, LIBRARY_RID, parseNoteBlocks } from '@rw/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ConflictError, docsApi, type DocHeadSaved, type DocReviewChoice, type NoteDoc } from './api'
import { askConfirm, askText } from './askText'
import type { FlashAction } from './flash'
import { AddToStudyDialog } from './StudyAddTo'
import { MoveNoteDialog, openDoc, undoAction } from './MoveNote'
import type { ToolbarItem } from './NoteToolbar'
import { usePhone } from './phoneLayout'
import { go } from './router'
import { Tag } from './parts/Tag'
import { TRASH_DAYS } from './noteTrash'
import { eulReul, josa, plural, revealLabel, t } from './i18n'

/** 블록을 쓰는 노트: 한 노트가 여러 블록을 써도 한 줄 */
const userRows = (users: { rid: string; doc: string; note: string; project?: string }[]) => [...new Map(users.map((u) => [`${u.rid}:${u.doc}`, { label: u.note, ...(u.project && { meta: u.project }) }])).values()]
const labelsOf = (body: string) => parseNoteBlocks(body).flatMap((b) => b.label ?? [])

/**
 * 노트 문서 도구 (명세 70): 개념노트와 프로젝트 마크다운 노트가 같은 코드로 하는 일.
 * 잠금(연필을 누르면 고치는 동안만 풀림) · 이름 바꾸기 · Finder에서 보기 · 옮기기(MoveNote.tsx) · 지우기(링크한 노트 수를 먼저 보이고, 되돌리기).
 * 서버의 한 경로(/api/researches/:rid/docs/*)를 부른다. stamp가 바뀌면(노트 파일 · 머리말이 바뀜) 다시 읽는다.
 */
export function useDocTools({ rid, doc, stamp, onSaved, onChanged, beforeRemove, onGone, onBack }: {
  rid: string
  /** 개념노트 id 또는 노트 본문 파일. 없으면(아직 읽는 중) 아무것도 하지 않는다 */
  doc: string | null | undefined
  /** 바뀌면 다시 읽는다 (화면이 가진 hash) */
  stamp?: string
  onSaved(msg: string, action?: FlashAction): void
  onChanged?(): void
  /** 지우기 전에: 고치던 글을 저장하고 고치기를 마친다. 되돌리면 그 글이 있게. 저장하지 못했으면 false (지우지 않는다) */
  beforeRemove?(): Promise<boolean>
  /** 지운 뒤 (화면을 닫거나 목록으로) */
  onGone?(): void
  /** 지운 것을 되돌린 뒤 (그 노트를 다시 연다) */
  onBack?(doc: string): void
}) {
  const phone = usePhone()
  const [d, setD] = useState<NoteDoc | null>(null)
  const [busy, setBusy] = useState(false)
  /** 고치려고 잠시 풀었다: 편집 완료 때 다시 잠근다 */
  const relock = useRef(false)
  /** 고치기 전에 있던 블록의 이름표: 편집 완료 때 지운 블록을 찾는다 (명세 123) */
  const had = useRef<string[]>([])
  const api = docsApi(rid)
  const reload = useCallback(async (): Promise<NoteDoc | null> => {
    if (!doc) return null
    try { const n = await docsApi(rid).read(doc); setD(n); return n } catch { setD(null); return null }
  }, [rid, doc])
  useEffect(() => { void reload() }, [reload, stamp])
  useEffect(() => { relock.current = false }, [rid, doc])

  const head = async (patch: Parameters<typeof api.setHead>[1], base = d): Promise<DocHeadSaved | null> => {
    if (!doc || !base) return null
    setBusy(true)
    try {
      const next = await api.setHead(base.doc, patch, base.headHash)
      setD(next); onChanged?.()
      return next
    } catch (e) {
      onSaved(e instanceof ConflictError ? t('다른 곳에서 노트가 바뀌어 고치지 않았습니다. 다시 해 주세요.', 'Not changed: the note changed elsewhere. Try again.') : (e as Error).message)
      void reload()
      return null
    } finally { setBusy(false) }
  }

  const setLocked = async (on: boolean) => {
    if (await head({ locked: on })) onSaved(on ? t('수정을 잠갔습니다', 'Editing locked') : t('잠금을 풀었습니다', 'Unlocked'))
  }

  /** 사용자 확인 고르기: 표시 없음 · 검토 예정 · 확인함 */
  const setReview = async (choice: DocReviewChoice) => {
    if (await head({ review: choice })) onSaved(choice === 'ok' ? t('확인함으로 표시했습니다', 'Marked as reviewed') : choice === 'todo' ? t('확인 전으로 표시했습니다', 'Marked as not reviewed') : t('확인 표시를 뺐습니다', 'Review mark removed'))
  }

  /** 요약 고치기 (빈 글이면 지운다). 됐으면 true */
  const setSummary = async (text: string): Promise<boolean> => {
    if (!await head({ summary: text.trim() || null })) return false
    onSaved(text.trim() ? t('요약을 적었습니다', 'Saved the summary') : t('요약을 지웠습니다', 'Removed the summary'))
    return true
  }

  /** 고치기를 시작할 때: 잠긴 노트면 고치는 동안만 푼다. 풀지 못하면 false */
  const beginEdit = async (): Promise<boolean> => {
    const n = d ?? await reload()
    had.current = labelsOf(n?.body ?? '')
    if (!n?.locked) return true
    if (!await head({ locked: false }, n)) return false
    relock.current = true
    onSaved(t('고치는 동안 잠금을 풀었습니다. 다 고치면 다시 잠급니다', 'Unlocked while you edit. It locks again when you click Done'))
    return true
  }
  /** 편집 완료 뒤: 잠시 푼 노트를 다시 잠근다 (저장 결과가 오기 전일 수 있어 다시 읽고 잠근다) */
  const endEdit = async (): Promise<void> => {
    await relockNote()
    const was = had.current
    had.current = []
    if (!was.length) return
    const n = await reload(), now = new Set(labelsOf(n?.body ?? ''))
    if (!n) return
    const users = await api.blockUsers(was.filter((l) => !now.has(l)), n.doc).catch(() => []), [first] = users
    if (!first) return
    const open = await askConfirm({
      title: t('다른 노트가 쓰는 블록을 지웠습니다', 'You deleted a block that other notes use'),
      items: userRows(users),
      hint: t('이 노트들에는 「블록을 찾을 수 없음」이 보입니다. 지운 글은 버전 기록에 있습니다.', 'These notes now show "Block not found". The deleted text is in the version history.'),
      ok: t('쓰는 노트 열기', 'Open the note'), no: t('닫기', 'Close'),
    })
    if (open) go(first.rid === LIBRARY_RID ? { page: 'library', topic: first.doc } : { page: 'part', rid: first.rid, file: first.doc })
  }
  const relockNote = async (): Promise<void> => {
    if (!relock.current) return
    relock.current = false
    const n = await reload()
    if (n && await head({ locked: true }, n)) onSaved(t('다시 잠갔습니다', 'Locked again'))
  }

  /** 이름 바꾸기. 바꿨으면 새 노트(프로젝트 노트는 폴더가 옮겨 doc이 바뀔 수 있다) */
  const rename = async (draft: string | null): Promise<NoteDoc | null> => {
    const name = draft?.replace(/\s+/g, ' ').trim()
    if (!d || !name || name === d.title) return null
    // 개념노트는 이름과 본문이 한 파일이라, 방금 저장한 본문 때문에 화면이 가진 hash가 옛것일 수 있다: 다시 읽고 바꾼다.
    // 그사이 다른 곳에서 이름을 바꿨으면 화면이 가진 것으로 보내 충돌로 알린다
    const now = await reload()
    const next = await head({ title: name }, now?.title === d.title ? now : d)
    if (!next) return next
    const renamed = t(`이름을 "${name}"${josa(name, '로')} 바꿨습니다`, `Renamed to "${name}"`), { relinked } = next
    // 프로젝트 노트: 옛 제목으로 적은 링크를 서버가 함께 고쳤다 (12/28 사용자 결정). 개념노트는 옛 제목이 별칭으로 남는다 (ConceptTitle.tsx)
    if (!relinked) { onSaved(renamed); return next }
    const say = [renamed, relinked.changed > 0 ? t(`노트 ${relinked.changed}개의 링크를 고쳤습니다`, `Fixed the links in ${plural(relinked.changed, 'note')}`) : '', relinked.locked > 0 ? t(`${relinked.locked}개는 잠겨 그대로입니다`, `${relinked.locked} locked, left as is`) : ''].filter(Boolean).join(' · ')
    onSaved(say, undoAction(relinked.undo, () => onChanged?.()))
    return next
  }

  const remove = async () => {
    if (!d) return
    const [links, users] = await Promise.all([api.backlinks(d.doc).catch(() => 0), api.blockUsers(labelsOf(d.body), d.doc).catch(() => [])])
    const ok = await askConfirm({
      title: t(`"${d.title}"${eulReul(d.title)} 지울까요?`, `Delete "${d.title}"?`),
      ...(users.length > 0 && { items: userRows(users) }),
      hint: [users.length > 0 ? t('위의 노트가 이 노트의 블록을 씁니다. 그 자리에는 「블록을 찾을 수 없음」이 보입니다.', 'The notes above use blocks of this note. They will show "Block not found" there.') : '', links > 0 ? t(`다른 노트 ${links}개가 이 노트를 링크합니다. 그 링크는 노트 없는 링크가 됩니다.`, `${plural(links, 'other note')} link to this note. Those links will point to no note.`) : '',
        t(`${TRASH_DAYS}일 보관한 뒤 지웁니다.`, `Kept for ${TRASH_DAYS} days, then deleted.`)].filter(Boolean).join(' '),
      ok: t('삭제', 'Delete'),
    })
    if (!ok) return
    if (beforeRemove && !(await beforeRemove())) return onSaved(NOT_DELETED())
    // 고치는 동안만 푼 잠금은 다시 걸고 지운다: 되돌리면 잠긴 채로 돌아오게
    await relockNote()
    try {
      const trashed = await api.trash(d.doc)
      onGone?.(); onChanged?.()
      onSaved(t(`"${d.title}"${eulReul(d.title)} 지웠습니다`, `Deleted "${d.title}"`), {
        label: t('되돌리기', 'Undo'),
        run: () => void api.restore(trashed.id).then((back) => { onChanged?.(); onBack?.(back.doc); onSaved(t('되살렸습니다', 'Restored')) }, (e: Error) => onSaved(e.message)),
      })
    } catch (e) { onSaved((e as Error).message) }
  }

  /** 옮기기 창 (12/28). 고치던 글을 먼저 저장해 미리 보이는 것이 저장된 글과 같게 한다 */
  const [moving, setMoving] = useState<NoteDoc | null>(null)
  /** 「공부에 추가…」 창 (명세 175 PR 3) */
  const [toStudy, setToStudy] = useState(false)
  const [toKnow, setToKnow] = useState(false)
  const startMove = async (know = false) => {
    if (beforeRemove && !(await beforeRemove())) return onSaved(t('저장하지 못한 글이 있어 옮기지 않았습니다. 저장 상태를 확인해 주세요.', 'Not moved: some text is not saved. Check the save status.'))
    await relockNote()
    setToKnow(know)
    setMoving(await reload())
  }
  /** 노트 화면이 그리는 창 (열었을 때만) */
  const dialog = toStudy && d ? <AddToStudyDialog name={d.title} url={appAddressOf(rid === LIBRARY_RID ? { kind: 'concept', id: d.doc } : { kind: 'note', rid, file: d.doc })} onClose={() => setToStudy(false)} /> : moving && <MoveNoteDialog rid={rid} note={moving} keep={toKnow} onClose={() => setMoving(null)}
    onMoved={(at, other) => { if (other) { onGone?.(); openDoc(at.rid, at.doc) } onChanged?.() }}
    // 사본을 반영하면(명세 175) 같은 라이브러리의 원래 노트를 열고, 되돌리면 사본을 연다: MoveNoteDialog가 그때도 other로 알린다
    onUndone={(at, other) => { onChanged?.(); if (other) { if (onBack) onBack(at.doc); else openDoc(at.rid, at.doc) } }} />

  /** ⋯ 메뉴의 공통 항목: 잠그기 · Finder에서 보기 · 옮기기 · 지우기 */
  const menu: ToolbarItem[] = d ? [
    d.locked
      ? { label: t('잠금 풀기', 'Unlock'), ui: '잠금 풀기', disabled: busy, tip: t('앱과 에이전트가 이 노트를 다시 고칠 수 있습니다', 'The app and agents can edit this note again'), onClick: () => void setLocked(false) }
      : { label: t('수정 잠그기', 'Lock editing'), ui: '수정 잠그기', disabled: busy, tip: t('앱과 에이전트가 고치지 않습니다. 연필을 누르면 고치는 동안만 풀립니다', 'The app and agents do not edit it. The pencil unlocks it while you edit'), onClick: () => void setLocked(true) },
    // 폰에서 누르면 손에 든 폰이 아니라 맥에서 창이 열린다
    ...(phone ? [] : [{ label: revealLabel(), ui: 'Finder에서 보기', onClick: () => { api.reveal(d.doc).catch((e: Error) => onSaved(e.message)) } }]),
    { label: t('공부에 추가…', 'Add to Study…'), ui: '공부에 추가', tip: t('공부의 장에서 읽을 것으로 더합니다. 노트는 이 자리에 그대로 있습니다', 'Adds it to the reading list of a study chapter. The note stays here'), onClick: () => setToStudy(true) },
    { label: t('옮기기…', 'Move…'), ui: '노트 옮기기', disabled: busy, tip: t('다른 주제 · 프로젝트나 지식 라이브러리로 옮기고 링크와 그림을 함께 고칩니다', 'Moves it to another topic, project or the knowledge library, and updates links and figures'), onClick: () => void startMove() },
    { label: t('삭제', 'Delete'), ui: '노트 지우기', danger: true, tip: t(`${TRASH_DAYS}일 보관 뒤 지웁니다`, `Kept for ${TRASH_DAYS} days, then deleted`), onClick: () => void remove() },
  ] : []

  /** 머리줄 상태 칸의 「잠김」 표시 */
  const lockTag = d?.locked ? <Tag title={t('잠긴 노트는 앱과 에이전트가 고치지 않습니다. 연필을 누르면 고치는 동안만 풀립니다', 'The app and agents do not edit locked notes. The pencil unlocks it while you edit')}>{t('잠김', 'Locked')}</Tag> : null

  return { doc: d, busy, reload, beginEdit, endEdit, rename, setLocked, setReview, setSummary, menu, lockTag, dialog, /** 「지식에 넣기…」: 지식 라이브러리를 고른 채로 연다 */ toKnowledge: () => void startMove(true) }
}

export const NOT_DELETED = () => t('저장하지 못한 글이 있어 지우지 않았습니다. 저장 상태를 확인해 주세요.', 'Not deleted: some text is not saved. Check the save status.')

/** 폰의 ⋯ 「이름 수정」 (2027-01-02 사용자 승인 시안 phone-places): 맥은 고치기를 열어 머리줄에서 바꾸는데, 폰에서는 본문을 고치지 않아 이름을 바꿀 길이 없었다 */
export function renameMenuItem(title: string, rename: (draft: string) => unknown, disabled: boolean): ToolbarItem {
  return { label: t('이름 수정', 'Rename'), ui: '폰 노트 이름 수정', disabled, tip: t('잠긴 노트는 이름을 바꾸지 않습니다', 'A locked note is not renamed'), onClick: () => void (async () => {
    const next = (await askText({ title: t('이름 수정', 'Rename'), label: t('이름', 'Name'), initial: title, ok: t('저장', 'Save') }))?.trim()
    if (next && next !== title) await rename(next)
  })() }
}

/** ⋯ 메뉴의 「파일 다시 읽기」: 두 노트 화면이 같은 항목을 쓴다 (명세 70 ④). onClick은 저장하지 않은 고침을 버리고 다시 읽는다 */
export function reloadMenuItem(onClick: () => void): ToolbarItem {
  return { label: t('파일 다시 읽기', 'Reload file'), ui: '파일 다시 읽기', tip: t('파일을 다시 읽습니다. 이 화면에서 저장하지 않은 고침은 버립니다', 'Reads the file again. Unsaved edits on this screen are discarded'), onClick }
}
