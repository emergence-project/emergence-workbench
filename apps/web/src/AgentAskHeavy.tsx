// 무거운 허락 카드의 칠 문장 칸 (AgentChatItems.tsx AskCard에서 쓴다)
import { useEffect, useRef, useState } from 'react'
import { heavySentence, heavyTyped, type HeavyTarget } from '@rw/core'
import { lang, t } from './i18n'
import { Button } from './parts/Button'

/**
 * 무거운 허락 (12/9 할 일 31, 사용자 결정 12/5 · 12/8): 되돌릴 수 없는 일은 번호 하나로 허락하지 않고 「사용자는 <대상>을 허용합니다」를 그대로 친다.
 * 친 글이 문장과 같을 때만 「허락」이 눌리고(서버도 다시 견준다), 친 문장은 답한 뒤의 한 줄에 남는다. 거절은 아래 번호 목록의 「아니요」로
 */
/** 「허락」을 누를 수 있는지: 친 글이 그 카드의 문장(한국어 · 영어)이고 답을 보내는 중이 아닐 때 */
export const heavyReady = (target: HeavyTarget, typed: string, busy: boolean): boolean => !busy && heavyTyped(target, typed) !== undefined
/** 칸에서 Enter로 보낼지: 한글 조합 중(isComposing)의 Enter는 글자를 마치는 키라 보내지 않는다 */
export const heavyEnter = (key: string, composing: boolean, ready: boolean): boolean => key === 'Enter' && !composing && ready

export function HeavyType({ target, busy, allow }: { target: HeavyTarget; busy: boolean; allow(typed: string): void }) {
  const [typed, setTyped] = useState('')
  const sentence = heavySentence(target, lang)
  const box = useRef<HTMLInputElement>(null)
  const ok = heavyReady(target, typed, busy)
  // 입력 중이 아니면 칸에 초점 (번호 목록보다 먼저: 허락은 치는 것으로만)
  useEffect(() => {
    const a = document.activeElement
    if (!a || a === document.body) box.current?.focus({ preventScroll: true })
  }, [])
  return (
    <div className="ac-say-box ac-heavy" data-ui="무거운 허락">
      <div className="muted ac-hint ac-choices-q">{t('되돌릴 수 없는 일입니다. 허락하려면 이 문장을 그대로 치세요', 'This cannot be undone. To allow it, type this sentence exactly')}</div>
      <div className="ac-heavy-sentence" data-ui="칠 허락 문장">{sentence}</div>
      <div className="ac-card-row">
        <input ref={box} className="ac-heavy-input" data-ui="허락 문장 칸" value={typed} aria-label={t('허락 문장', 'Sentence to allow')} autoComplete="off" spellCheck={false}
          onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (heavyEnter(e.key, e.nativeEvent.isComposing, ok)) { e.preventDefault(); allow(typed) } }} />
        <Button sm data-ui="무거운 허락 버튼" disabled={!ok} onClick={() => allow(typed)}>{t('허락', 'Allow')}</Button>
      </div>
    </div>
  )
}
