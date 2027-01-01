import { useLayoutEffect, useRef, useState, type ChangeEvent, type ClipboardEvent, type FocusEvent, type KeyboardEvent, type Ref, type RefObject, type SyntheticEvent, type TextareaHTMLAttributes } from 'react'
import { bulletsToMarkdown, markdownToBullets } from '@rw/core'
import { applyEdit, onListCopy, onListKey, onListPaste, onMarkKey } from '../listInput'
import { hereRid, useRefMenu } from '../RefMenu'
import { refLink } from '../refText'
import { SendArea } from './SendArea'

/**
 * 글 입력란의 목록 쓰기를 모든 여러 줄 입력란에 같게 (12/1 사용자 결정 「다른 것도 다 통일하자」, #847을 넓힘):
 * 줄 맨 앞의 「- 」 · 「* 」는 글머리 「• 」로 보이고, • 줄에서 Enter는 다음 •, 빈 •에서 Enter는 목록 끝, Tab · Shift+Tab은 들여쓰기 · 내어쓰기.
 * 부르는 쪽의 값(value · setValue)은 늘 마크다운(「- 」)이다: •는 이 입력란 안에서만 보이므로 저장 · 보내기 · 초안(draftMap)은 고치지 않아도 된다.
 * 바깥에서 온 글(되살린 초안, 고치기로 연 저장된 글)의 줄 맨 앞 「- 」도 「• 」로 보인다(12/1 피드백 「- 가 바뀌지 않고 아랫줄에 반복」: 전에는 「- 」 그대로 보여 Enter마다 「- 」가 이어졌다).
 * 붙여 넣은 글의 「- 」도 「• 」로 보인다(12/26, onListPaste). 한글 조합 중에는 바꾸지 않는다(onListKey).
 */
export function useListText(value: string, setValue: (v: string) => void) {
  // 보이는 글(• 포함). 바깥 값이 이 글의 마크다운과 다르면(보낸 뒤 비우기, 초안 되살리기, 받아 온 글) 바깥 값을 • 로 바꿔 보인다
  const [shown, setShown] = useState(() => markdownToBullets(value))
  const display = bulletsToMarkdown(shown) === value ? shown : markdownToBullets(value)
  if (display !== shown) setShown(display)
  const set = (v: string) => { setShown(v); setValue(bulletsToMarkdown(v)) }
  return {
    value: display, set,
    onChange: (e: ChangeEvent<HTMLTextAreaElement>) => set(e.target.value),
    onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => onListKey(e, set, { bullets: true }),
    onPaste: (e: ClipboardEvent<HTMLTextAreaElement>) => onListPaste(e),
    onCopy: onListCopy, onCut: onListCopy,
  }
}

type AreaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> & { ref?: Ref<HTMLTextAreaElement> }

/** 입력란 높이를 글에 맞춘다 (CSS의 min-height · max-height 안에서). 상자 크기 계산(border-box · content-box) 둘 다 */
function fitHeight(el: HTMLTextAreaElement): void {
  // 숨은 동안(display: none)은 잴 수 없다: 0으로 굳히지 않고 비워 두면, 보일 때 useFitHeight가 다시 잰다
  if (!el.offsetWidth) { el.style.height = ''; return }
  const cs = getComputedStyle(el)
  const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom)
  const border = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth)
  el.style.height = 'auto'
  el.style.height = `${cs.boxSizing === 'border-box' ? el.scrollHeight + border : el.scrollHeight - pad}px`
}

/** 글이 바뀔 때, 그리고 폭이 바뀔 때(숨은 칸이 열릴 때도) 높이를 다시 잰다. 높이만 바뀐 것은 재지 않는다: 손으로 늘린 높이가 남는다 */
export function useFitHeight(ref: RefObject<HTMLTextAreaElement | null>, value: string, on: boolean): void {
  useLayoutEffect(() => { if (on && ref.current) fitHeight(ref.current) }, [ref, on, value])
  useLayoutEffect(() => {
    const el = ref.current
    if (!on || !el) return
    let width = el.offsetWidth
    const watch = new ResizeObserver(() => {
      if (el.offsetWidth === width) return
      width = el.offsetWidth
      if (width) fitHeight(el) // 숨을 때는 재지 않고 있던 높이를 둔다: 다시 열 때 줄었다 늘지 않는다
    })
    watch.observe(el)
    return () => watch.disconnect()
  }, [ref, on])
}

/**
 * 목록 쓰기와 글 꾸미기(⌘B · ⌘E · 고른 글 감싸기, onMarkKey)를 하는 여러 줄 입력란. value · onText는 마크다운. onKeyDown(Esc 닫기 등)이 먼저 받고, 막지 않았으면 목록 쓰기.
 * onSend를 주면 ⌘↵로 보내는 SendArea로 그린다.
 * @ · [[를 치면 노트 · 개념노트 · 문헌 · 파일을 찾는 목록이 뜨고, 고른 것은 글 속 링크로 들어간다 (12/23 사용자 결정 「기본 설정으로」).
 * grow: 높이를 글에 맞춘다 (12/2 피드백 「편집할 때 itemize/enumerate가 깨진다」: 저장된 글을 고치기로 열면 세 줄 상자에 갇혀 번호 · 글머리 목록이 보이지 않았다)
 */
export function ListArea({ value, onText, onKeyDown, onSelect, onBlur, onPaste, onSend, grow, rid, agents, localOnly = false, ref, ...rest }: AreaProps & {
  value: string; onText(v: string): void; onSend?(): void; grow?: boolean
  /** 참조를 찾을 프로젝트. 없으면 지금 화면의 프로젝트 */
  rid?: string
  /** 여기 적은 @claude가 에이전트를 부르는가: @ 목록의 맨 위에 에이전트를 둔다 */
  agents?: boolean
  /** Do not send unconfirmed text to reference search. */
  localOnly?: boolean
}) {
  const list = useListText(value, onText)
  const own = useRef<HTMLTextAreaElement | null>(null)
  useFitHeight(own, list.value, !!grow)
  const setRef = (el: HTMLTextAreaElement | null) => {
    own.current = el
    if (typeof ref === 'function') ref(el)
    else if (ref) ref.current = el
  }
  const refs = useRefMenu(own, (x, at) => {
    const el = own.current
    if (!el) return
    const link = refLink(x, rid ?? hereRid())
    const end = at.start + link.length
    applyEdit(el, { value: el.value.slice(0, at.start) + link + el.value.slice(at.end), start: end, end }, list.set)
  }, rid, agents)
  const sync = localOnly ? refs.close : refs.sync
  const area = {
    ...rest, ref: setRef, value: list.value, onCopy: list.onCopy, onCut: list.onCut,
    onChange: (e: ChangeEvent<HTMLTextAreaElement>) => { list.onChange(e); sync() },
    onSelect: (e: SyntheticEvent<HTMLTextAreaElement>) => { onSelect?.(e); sync() },
    onBlur: (e: FocusEvent<HTMLTextAreaElement>) => { refs.close(); onBlur?.(e) },
    onPaste: (e: ClipboardEvent<HTMLTextAreaElement>) => { onPaste?.(e); list.onPaste(e) },
    onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => { if (!localOnly && refs.key(e)) return; onKeyDown?.(e); if (!e.defaultPrevented && !onMarkKey(e, list.set)) list.onKeyDown(e) },
  }
  return <>{onSend ? <SendArea {...area} onSend={onSend} /> : <textarea {...area} />}{!localOnly && refs.menu}</>
}
