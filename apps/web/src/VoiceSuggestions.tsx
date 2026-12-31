import { useLayoutEffect, useRef, useState } from 'react'
import { Decoration, EditorView } from '@codemirror/view'
import { StateEffect, StateField } from '@codemirror/state'
import type { VoiceChoice } from './dictation'
import { IconButton, TextButton } from './parts/Button'
import { PickChip } from './parts/PickChip'
import { Icon } from './icons'
import { t } from './i18n'

type Suggestion = VoiceChoice & { word: string; resolved?: boolean }
type Range = { from: number; to: number }
const markWords = StateEffect.define<Range[]>()
const marks = StateField.define({
  create: () => Decoration.none,
  update(value, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(markWords)) return Decoration.set(effect.value.map(({ from, to }) =>
        Decoration.mark({ class: 'voice-mark' }).range(from, to)))
    }
    return transaction.docChanged ? Decoration.none : value
  },
  provide: field => EditorView.decorations.from(field),
})

// Native textareas cannot style individual words. Mirror only the visible geometry,
// leaving selection, typing and accessibility entirely with the original control.
function mirror(el: HTMLTextAreaElement, ranges: Range[]) {
  const layer = document.createElement('div')
  layer.className = 'voice-mirror'
  layer.setAttribute('aria-hidden', 'true')
  let at = 0
  for (const { from, to } of ranges) {
    const mark = document.createElement('span')
    mark.className = 'voice-mark'
    mark.textContent = el.value.slice(from, to)
    layer.append(el.value.slice(at, from), mark)
    at = to
  }
  layer.append(el.value.slice(at), '\u200b')
  el.after(layer)
  const scroll = () => { layer.scrollTop = el.scrollTop; layer.scrollLeft = el.scrollLeft }
  const align = () => {
    const style = getComputedStyle(el)
    for (const key of ['font', 'line-height', 'letter-spacing', 'padding', 'white-space', 'overflow-wrap',
      'tab-size', 'text-align', 'text-indent', 'word-break', 'word-spacing', 'direction'])
      layer.style.setProperty(key, style.getPropertyValue(key))
    Object.assign(layer.style, {
      left: el.offsetLeft + el.clientLeft + 'px', top: el.offsetTop + el.clientTop + 'px',
      width: el.clientWidth + 'px', height: el.clientHeight + 'px',
    })
    scroll()
  }
  const resize = new ResizeObserver(align)
  resize.observe(el)
  el.addEventListener('scroll', scroll)
  align()
  return () => { resize.disconnect(); el.removeEventListener('scroll', scroll); layer.remove() }
}

export function VoiceSuggestions({ target, items, choose, clear }: {
  target: { node: HTMLElement; initial: string; at: number }
  items: Suggestion[]
  choose: (index: number, word: string) => void
  clear: () => void
}) {
  const restoreFocus = useRef<number | null>(null)
  const [edit, setEdit] = useState<{ index: number; value: string } | null>(null)
  useLayoutEffect(() => {
    const { node, initial, at } = target
    const ranges = items.filter(item => !item.resolved).map(item => ({
      from: at + item.start, to: at + item.start + item.word.length,
    }))
    if (!ranges.length) return
    if (node instanceof HTMLTextAreaElement) return node.value === initial ? mirror(node, ranges) : undefined
    const view = EditorView.findFromDOM(node)
    if (!view || view.state.doc.toString() !== initial) return
    if (!view.state.field(marks, false)) view.dispatch({ effects: StateEffect.appendConfig.of(marks) })
    view.dispatch({ effects: markWords.of(ranges) })
    return () => { if (node.isConnected) view.dispatch({ effects: markWords.of([]) }) }
  }, [target, items])
  const cancelEdit = () => {
    restoreFocus.current = edit?.index ?? null
    setEdit(null)
  }
  const apply = (i: number, word: string) => {
    if (!word.trim()) return
    setEdit(null)
    choose(i, word.trim())
  }
  return <div className="voice-choices">
    {items.map((item, i) => {
      const label = t('교정 후보', 'Suggestions')
      const options = item.kind === 'number' ? [item.to, '육점오'] : [item.to]
      const custom = item.word !== item.from && !options.includes(item.word)
      return <div className="voice-choice" key={i}>
        <span className="voice-source">{label} :
          <TextButton inherit type="button" data-tip={t('원문 유지', 'Keep original')} onClick={() => apply(i, item.from)}>
            <span className={item.resolved ? '' : 'voice-mark'}>{item.from}</span>
          </TextButton>
          <span aria-hidden>→</span>
        </span>
        {edit?.index === i ? <div className="voice-options voice-custom">
          <input autoFocus autoComplete="off" spellCheck={false} placeholder={t('직접 작성', 'Custom value')} aria-label={t('직접 작성', 'Custom value')} value={edit.value}
            onFocus={e => e.target.select()} onChange={e => setEdit({ index:i, value:e.target.value })}
            onKeyDown={e => {
              e.stopPropagation()
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Enter') { e.preventDefault(); apply(i, edit.value) }
              if (e.key === 'Escape') { e.preventDefault(); cancelEdit() }
            }}/>
          <PickChip disabled={!edit.value.trim()} onClick={() => apply(i, edit.value)}>{t('적용', 'Apply')}</PickChip>
          <PickChip onClick={cancelEdit}>{t('취소', 'Cancel')}</PickChip>
        </div> : <div className="voice-options" role="group" aria-label={label + ' ' + item.from}>
          {options.map(word => <PickChip key={word} on={word === item.word}
            onClick={() => apply(i, word)}>{word}</PickChip>)}
          <PickChip on={custom} ref={button => {
            if (button && restoreFocus.current === i) {
              restoreFocus.current = null
              button.focus()
            }
          }} onClick={() => setEdit({ index:i, value:item.word })}>
            {custom ? item.word : t('직접 작성', 'Write my own')}
          </PickChip>
        </div>}
      </div>
    })}
    <IconButton muted type="button" aria-label={t('후보 닫기', 'Dismiss suggestions')} onClick={clear}>{Icon.x}</IconButton>
  </div>
}
