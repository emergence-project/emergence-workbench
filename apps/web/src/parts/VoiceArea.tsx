import { useEffect, useRef, type ComponentProps, type ReactNode, type RefObject } from 'react'
import { useVoiceArea } from '../VoiceInput'
import { cx } from './cx'
import { ListArea } from './ListArea'

/**
 * 말로도 적는 ListArea (12/31 피드백 16:05): 메모 · 피드백 · 작업 · 에이전트에게 보낼 글처럼 길게 쓰는 칸. 대화 입력란과 같은 받아쓰기다.
 * 마이크는 글 칸의 오른쪽 아래에 있다. 바로 아래에 저장 · 보내기 줄이 있으면 row로 그 줄을 그리고, 받은 mic을 그 단추 왼쪽에 둔다.
 * 말하는 동안 글 칸과 row는 숨고, Esc는 받아쓰기만 그만둔다(창은 닫히지 않는다). 받아쓰기를 끄면 ListArea와 같다.
 */
export function VoiceArea({ onText, keep, row, disabled, ref, ...rest }: Omit<ComponentProps<typeof ListArea>, 'ref' | 'hidden' | 'localOnly'> & {
  ref?: RefObject<HTMLTextAreaElement | null>
  /** 같은 칸이 다른 글을 받을 때 그 글의 이름: 바뀌면 듣던 말을 버린다 */
  keep?: string
  row?(mic: ReactNode): ReactNode
}) {
  const own = useRef<HTMLTextAreaElement>(null)
  const area = ref ?? own
  const voice = useVoiceArea(area, onText, { keep, markdown: true, disabled: !!disabled })
  const { active } = voice
  const cancel = useRef(voice.cancel)
  cancel.current = voice.cancel
  useEffect(() => {
    if (!active) return
    const el = area.current // 말하는 동안에도 숨어 있을 뿐 같은 칸이다
    // 창(Dialog)과 메모 칸도 Esc를 받으므로 먼저 받는다
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) return
      e.preventDefault()
      e.stopImmediatePropagation()
      cancel.current()
    }
    window.addEventListener('keydown', esc, true)
    return () => {
      window.removeEventListener('keydown', esc, true)
      // 누른 단추가 사라져 초점을 잃었으면 글 칸으로
      if (document.activeElement === document.body) el?.focus()
    }
  }, [active, area])
  // 글 칸을 맨 앞에: label 안에서 이름을 누르면 단추가 아니라 글 칸이 받는다
  return <>
    <div className={cx('voice-box', !row && voice.mic && 'with-mic')}>
      <ListArea {...rest} ref={area} disabled={disabled} hidden={active} localOnly={active} onText={(v) => { voice.clear(); onText(v) }} />
      {!row && voice.mic}
    </div>
    {voice.panel}
    {voice.result}
    {!active && row?.(voice.mic)}
  </>
}
