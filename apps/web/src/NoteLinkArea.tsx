import { useRef, useState, type SyntheticEvent, type TextareaHTMLAttributes } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, notesApi } from './api'
import { ATTACH_NAME } from './ChatChips'
import { CaretMenu, menuAt, useCaretMenu } from './parts/CaretMenu'
import { ListArea } from './parts/ListArea'
import { noteLinkPicks } from './noteLink'
import { qk } from './queries'
import { t } from './i18n'

/**
 * 노트 링크를 넣는 여러 줄 입력란 (12/23 피드백 09:12, 프로젝트 설명 칸): 목록 쓰기(ListArea)에 @ 메뉴를 더했다.
 * 고르면 [노트 이름](저장소 경로)가 글에 들어간다. 메뉴는 에이전트 입력란과 같은 부품(CaretMenu)이다. 높이는 글에 맞춰 늘고, 넘치면 안에서 내린다
 */
export function NoteLinkArea({ rid, value, onText, className = '', ...rest }: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> & { rid: string; value: string; onText(v: string): void }) {
  const box = useRef<HTMLTextAreaElement>(null)
  const [caret, setCaret] = useState(0)
  const [closed, setClosed] = useState<number | null>(null)
  // 입력란이 보이는 「• 」와 값의 「- 」는 길이가 같아 커서 자리가 그대로 맞는다
  const found = menuAt(value, caret)
  const menu = found?.kind === '@' && found.start !== closed ? found : null
  const notes = useQuery({ queryKey: qk.notes(rid), queryFn: () => notesApi(rid).list(), enabled: !!menu }).data
  const tree = useQuery({ queryKey: qk.repoTree(rid), queryFn: () => api.research(rid).repoTree(), enabled: !!menu && menu.query.length >= 2 }).data
  const insert = (link: string) => {
    if (!menu) return
    const at = menu.start + link.length
    onText(value.slice(0, menu.start) + link + value.slice(caret))
    setCaret(at)
    requestAnimationFrame(() => { box.current?.focus(); box.current?.setSelectionRange(at, at) })
  }
  const picks = menu ? noteLinkPicks(menu.query, notes ?? [], tree?.files ?? [], insert, { note: ATTACH_NAME.note, file: ATTACH_NAME.file }) : []
  const caretMenu = useCaretMenu(menu, picks, () => setClosed(menu?.start ?? null))
  const track = (e: SyntheticEvent<HTMLTextAreaElement>) => setCaret(e.currentTarget.selectionStart)
  return (
    <div className="note-link-area">
      <ListArea {...rest} grow ref={box} className={className} value={value} onSelect={track} onBlur={() => setClosed(menu?.start ?? closed)}
        onText={(v) => { setCaret(box.current?.selectionStart ?? v.length); setClosed(null); onText(v) }}
        onKeyDown={(e) => { if (!e.nativeEvent.isComposing) caretMenu.onKey(e) }} />
      {menu && <CaretMenu box={box} picks={picks} hi={caretMenu.hi} setHi={caretMenu.setHi} ui="노트 링크 메뉴"
        none={menu.query ? t('맞는 것이 없습니다', 'Nothing matches') : t('노트 이름을 쓰세요 (파일은 두 글자부터)', 'Type a note name (files from two letters)')} />}
    </div>
  )
}
