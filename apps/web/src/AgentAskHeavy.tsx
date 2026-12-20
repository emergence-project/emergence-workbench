// 무거운 허락 카드의 칠 문장 칸 (AgentChatItems.tsx AskCard에서 쓴다)
import { useEffect, useRef } from 'react'
import { heavySentence, heavyTyped, type HeavyTarget } from '@rw/core'
import { lang, t } from './i18n'
import { CopyButton } from './AgentChatParts'

/**
 * 무거운 허락 (12/9 할 일 31, 사용자 결정 12/5 · 12/8): 되돌릴 수 없는 일은 번호 하나로 허락하지 않고 「사용자는 <대상>을 허용합니다」를 그대로 친다.
 * 친 글이 문장과 같을 때만 「허락」이 눌리고(서버도 다시 견준다), 친 문장은 답한 뒤의 한 줄에 남는다. 거절은 단추 줄의 「거절 · 이유 쓰기」로
 */
/** 「허락」을 누를 수 있는지: 친 글이 그 카드의 문장(한국어 · 영어)이고 답을 보내는 중이 아닐 때 */
export const heavyReady = (target: HeavyTarget, typed: string, busy: boolean): boolean => !busy && heavyTyped(target, typed) !== undefined
/** 칸에서 Enter로 보낼지: 한글 조합 중(isComposing)의 Enter는 글자를 마치는 키라 보내지 않는다 */
export const heavyEnter = (key: string, composing: boolean, ready: boolean): boolean => key === 'Enter' && !composing && ready

/**
 * 칠 문장 칸 (12/15 사용자 결정 「대화 카드 모음」): 문장은 복사 칸(오른쪽 끝에 복사 단추)에, 그 아래 부드러운 입력란.
 * 「허락」 단추는 카드의 단추 줄(Choices)에 있고, 친 글이 맞을 때만 눌린다. 칸에서 Enter도 같다. 빈칸 · 끝 마침표 차이는 heavyTyped가 넘긴다
 */
export function HeavyType({ target, typed, onTyped, onEnter, ok }: { target: HeavyTarget; typed: string; onTyped(v: string): void; onEnter(): void; ok: boolean }) {
  const sentence = heavySentence(target, lang)
  const box = useRef<HTMLInputElement>(null)
  // 입력 중이 아니면 칸에 초점 (단추 줄보다 먼저: 허락은 치는 것으로만)
  useEffect(() => {
    const a = document.activeElement
    if (!a || a === document.body) box.current?.focus({ preventScroll: true })
  }, [])
  return (
    <div className="ac-heavy" data-ui="무거운 허락">
      <div className="muted ac-hint">{t('허락하려면 아래 문장을 그대로 쓰세요', 'To allow it, type the sentence below exactly')}</div>
      <div className="ac-heavy-copy">
        <span className="ac-heavy-sentence" data-ui="칠 허락 문장">{sentence}</span>
        <CopyButton text={sentence} />
      </div>
      <input ref={box} className="ac-heavy-input" data-ui="허락 문장 칸" value={typed} aria-label={t('허락 문장', 'Sentence to allow')} autoComplete="off" spellCheck={false}
        placeholder={t('위 문장을 붙여 넣거나 그대로 쓰세요', 'Paste or type the sentence above')}
        onChange={(e) => onTyped(e.target.value)} onKeyDown={(e) => { if (heavyEnter(e.key, e.nativeEvent.isComposing, ok)) { e.preventDefault(); onEnter() } }} />
    </div>
  )
}
