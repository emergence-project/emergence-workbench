import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useAutosave, type AutosaveOptions } from './autosave'
import type { EditView } from './NoteToolbar'
import { store } from './store'
import { t } from './i18n'
import { Button } from './parts/Button'
import { usePhone } from './phoneLayout'

const VIEW_KEY = 'rw-note-edit-view'

/** 사용자가 고친 이름. 이름 칸을 연 때 그대로면 null: 고치는 동안 바깥(에이전트나 다른 창)이 바꾼 이름을 옛 이름으로 되돌리지 않게 */
export const newTitle = (draft: string | null, opened: string | null): string | null => (draft === opened ? null : draft)

/**
 * 노트 화면의 고치기 흐름 (노트 화면 틀 2단계): 읽기/고치기, 보기, 이름 초안, 저장 시각, 알림,
 * 저장 상태 옆 행동(충돌이면 "파일 다시 읽기", 실패면 "다시 저장"), "편집 완료".
 * 저장 자체는 저장기(autosave.ts)가 맡고, 노트 종류는 불러오기·바깥 변경·편집 완료 뒤 할 일만 채운다.
 */
export function useNoteEdit(key: string, { write, onState, onSaved, onLeft, mtime, blocked }: Pick<AutosaveOptions, 'write' | 'onState' | 'onSaved'> & {
  /**
   * 고치던 채로 화면을 떠났다 (다른 노트로 가거나 탭을 닫음). 본문의 마지막 저장이 끝난 뒤 부른다.
   * finish의 after와 같은 일(고친 이름 저장 · 다시 잠그기)을 한다
   */
  onLeft?(title: string | null): unknown
  /** 파일의 마지막 고친 때 (저장 시각을 이보다 앞으로 보이지 않는다) */
  mtime?: number
  /** 지금은 저장하지 않는다 (지우는 중 등) */
  blocked?(): boolean
}) {
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const { saver, state } = useAutosave(key, {
    write: async (text, hash) => { const next = await write(text, hash); setSavedAt(Date.now()); return next },
    onState, onSaved,
    onError: (e) => setNotice(e.message),
  })
  // 저장을 멈추면 그 앞의 알림(「바뀐 내용을 불러왔습니다」)은 더 맞지 않는다: 멈춘 까닭만 남긴다
  useEffect(() => { if (state === 'conflict') setNotice(null) }, [state])
  const [editing, setEditing] = useState(false)
  const [picked, setViewState] = useState<EditView>(() => store.get<EditView>(VIEW_KEY, 'live'))
  // 폰에는 보기를 고르는 자리가 없다: 좁은 화면에 맞는 「바로 보기」만 쓴다 (2027-01-02)
  const view = usePhone() ? 'live' : picked
  const setView = useCallback((v: EditView) => { setViewState(v); store.set(VIEW_KEY, v) }, [])
  const [titleDraft, setTitleDraft] = useState<string | null>(null)
  useEffect(() => { if (mtime) setSavedAt((at) => Math.max(at ?? 0, mtime)) }, [mtime])
  const blockedRef = useRef(blocked)
  blockedRef.current = blocked
  const saveNow = useCallback(async () => (blockedRef.current?.() ? false : saver.flush()), [saver])

  /** 고치기를 연 때의 이름 (닫혀 있으면 null) */
  const opened = useRef<string | null>(null)
  // 떠날 때의 값과 함수: 마지막으로 그린 화면의 것
  const left = useRef<() => unknown>(() => undefined)
  useEffect(() => { const title = newTitle(titleDraft, opened.current); left.current = () => (opened.current !== null && onLeft ? saver.settled().then(() => onLeft(title)) : undefined) })
  useEffect(() => () => { left.current() }, [saver])

  /** 연필: 이름을 글 칸으로 열고, 본문 편집기를 여는 노트면 편집기도 연다 */
  const start = (title: string, openEditor = true) => { opened.current = title; setTitleDraft(title); if (openEditor) setEditing(true) }
  /**
   * 편집 완료 (Esc): 저장을 마친 뒤에 닫는다. 저장하지 못했으면(충돌 포함) 닫지 않는다:
   * 닫으면 저장하지 않은 원문으로 돌아갈 길이 없다. 닫은 뒤 고친 이름을 받아 할 일을 한다.
   */
  const finish = async (after?: (title: string | null) => unknown): Promise<boolean> => {
    if (saver.state !== 'saved' && !(await saveNow())) return false
    const draft = newTitle(titleDraft, opened.current)
    opened.current = null
    setTitleDraft(null)
    setEditing(false)
    await after?.(draft)
    return true
  }

  /**
   * 노트를 지우기 전에: 고치던 글을 저장하고 고치기를 닫는다 (고친 이름은 버린다). 저장하지 못했으면 false.
   * 떠날 때 할 일(onLeft)은 지운 노트에 남지 않는다
   */
  const finishForDelete = async (): Promise<boolean> => {
    while (saver.state !== 'saved') if (!(await saveNow())) return false // 저장하는 사이 더 적은 글까지
    opened.current = null
    flushSync(() => { setTitleDraft(null); setEditing(false) })
    return true
  }

  /** 폰의 ⋯ › 「이름 수정」은 고치는 중에도 누른다: 고치던 글을 먼저 저장해, 이름이 바꾼 파일과 부딪혀 저장이 멈추지 않게 한다 */
  const renameSaved = (rename: (title: string) => unknown) => async (title: string) => { if (saver.state === 'saved' || await saveNow()) await rename(title) }

  /** 머리줄의 저장 상태 옆 행동 */
  const saveAction = (reload: () => void): ReactNode => state === 'conflict'
    ? <Button sm title={t('이 화면에서 저장하지 않은 고침을 버리고 파일을 다시 읽습니다', 'Discard unsaved edits on this screen and reload the file')} onClick={reload}>{t('파일 다시 읽기', 'Reload file')}</Button>
    : state === 'error' ? <Button sm onClick={() => void saveNow()}>{t('다시 저장', 'Save again')}</Button> : undefined

  return { saver, state, editing, setEditing, view, setView, titleDraft, setTitleDraft, savedAt, notice, setNotice, saveNow, start, finish, finishForDelete, renameSaved, saveAction }
}
