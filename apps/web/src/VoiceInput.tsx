import type { EditorView } from '@codemirror/view'
import { flushSync } from 'react-dom'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { type DraftTarget, reviewedEdit, voiceChoices, type VoiceChoice } from './dictation'
import { Icon } from './icons'
import { t } from './i18n'
import { VoiceSuggestions } from './VoiceSuggestions'
import { IconButton } from './parts/Button'
import { applyEdit } from './listInput'
import { bulletsToMarkdown } from '@rw/core'
import { record, type Caption as Frame, useDictationEnabled } from './plugins/input'
import { draftSource } from './unsent'
import './voiceInput.css'

let activeSessions = 0
draftSource(() => activeSessions > 0)

function Microphone({ start, disabled }: { start: () => void; disabled: boolean }) {
  const [authorized, setAuthorized] = useState(false)
  useEffect(() => {
    let closed = false
    let permission: PermissionStatus | undefined
    function update() { setAuthorized(permission?.state === 'granted') }
    void navigator.permissions?.query({ name: 'microphone' as PermissionName }).then(status => {
      if (closed) return
      permission = status
      update()
      status.addEventListener('change', update)
    }).catch(() => {})
    return () => { closed = true; permission?.removeEventListener('change', update) }
  }, [])
  return <IconButton className="voice-mic" muted={!authorized} type="button" disabled={disabled}
    data-tip={authorized ? t('받아쓰기','Dictate') : t('받아쓰기 · 마이크 권한 필요','Dictate · Microphone permission needed')}
    aria-label={t('받아쓰기','Dictate')} onMouseDown={event => event.preventDefault()} onClick={event => { if (event.isTrusted) start() }}>{Icon.mic}</IconButton>
}

type Cursor = {
  node: HTMLElement
  initial: string
  at: number
  replace: (from: number, to: number, insert: string) => boolean
}
type Capture = DraftTarget & { node: HTMLElement }
type Options = { keep?: string; disabled?: boolean; note?: boolean }
function useVoiceEditor(read: () => Cursor | null, { keep, disabled = false, note = false }: Options) {
  const enabled = useDictationEnabled()
  const [capture, setCapture] = useState<Capture | null>(null)
  const [notice, setNotice] = useState('')
  const [offer, setOffer] = useState<{ target: Capture; items: (VoiceChoice & { word: string })[] } | null>(null)
  useEffect(() => {
    const reset = () => { setCapture(null); setOffer(null); setNotice('') }
    reset()
    window.addEventListener('hashchange', reset)
    return () => window.removeEventListener('hashchange', reset)
  }, [keep, enabled, disabled])
  const start = () => {
    if (!enabled || disabled || capture) return
    const cursor = read()
    if (!cursor) return
    const { initial, at, node } = cursor
    setNotice('')
    setOffer(null)
    setCapture({ initial, at, node, keep, route: location.hash })
  }
  const current = (target: Capture) => {
    const cursor = read()
    return enabled && !disabled && cursor && cursor.node === target.node && cursor.node.isConnected &&
      target.route === location.hash && target.keep === keep && target.initial === cursor.initial ? cursor : null
  }
  const finish = (frame?: Frame) => {
    flushSync(() => setCapture(null))
    if (!capture || !frame) return
    const cursor = current(capture)
    const addition = frame.text || ''
    const edit = cursor && reviewedEdit(capture, { keep, route: location.hash, initial: cursor.initial }, addition)
    if (!cursor || !edit || !cursor.replace(capture.at, capture.at, addition)) {
      setNotice(t('입력란이 바뀌었거나 글자 수 한도를 넘어 받아쓰기를 적용하지 않았습니다.', 'Draft changed or too long. Dictation was not inserted.'))
      return
    }
    if (frame.incomplete) setNotice(t('일부 구간을 인식하지 못했습니다.', 'Some speech could not be transcribed.'))
    const items = voiceChoices(addition, frame.fix).map(item => ({ ...item, word: item.from }))
    if (items.length) setOffer({ items, target: { ...capture, initial: edit.value } })
  }
  const choose = (index: number, word: string) => {
    const item = offer?.items[index]
    if (!offer || !item) return
    const { target, items } = offer
    const start = target.at + item.start
    const end = start + item.word.length
    if (word !== item.word && !current(target)?.replace(start, end, word)) { setOffer(null); return }
    const delta = word.length - item.word.length
    setOffer({
      items: items.map((entry, i) => i === index ? { ...entry, word, resolved: true } : i < index ? entry : { ...entry, start: entry.start + delta }),
      target: { ...target, initial: target.initial.slice(0, start) + word + target.initial.slice(end) },
    })
  }
  const clear = () => { setOffer(null); setNotice('') }
  return {
    active: !!capture && enabled && !disabled, start, clear,
    /** 말하는 중에 그만둔다. 녹음 연결은 패널이 사라지며 닫힌다 */
    cancel: () => setCapture(null),
    mic: enabled && !capture ? <Microphone start={() => start()} disabled={disabled}/> : null,
    panel: capture && enabled && !disabled ? <VoiceInput target={capture} note={note} finish={finish}/> : null,
    result: !enabled || disabled ? null : notice ? <div className="voice-warning" role="status">{notice}</div> :
      offer && offer.target.keep === keep ? <VoiceSuggestions {...offer} choose={choose} clear={clear}/> : null,
  }
}

export function useVoiceArea(ref: RefObject<HTMLTextAreaElement | null>, set: (value: string) => void, options: Options & { markdown?: boolean }) {
  return useVoiceEditor(() => {
    const el = ref.current
    if (!el || el.readOnly || el.disabled) return null
    return { node: el, initial: el.value, at: el.selectionDirection === 'backward' ? el.selectionStart : el.selectionEnd,
      replace(from, to, insert) {
        const value = el.value.slice(0, from) + insert + el.value.slice(to)
        if (el.maxLength >= 0 && value.length > el.maxLength) return false
        const end = from + insert.length
        applyEdit(el, { value, start: end, end }, v => set(options.markdown ? bulletsToMarkdown(v) : v))
        return true
      } }
  }, options)
}

export function useNoteVoice(view: RefObject<EditorView | null>, keep: string, disabled = false) {
  return useVoiceEditor(() => {
    const v = view.current
    if (!v || v.state.readOnly) return null
    return { node: v.contentDOM, initial: v.state.doc.toString(), at: v.state.selection.main.head,
      replace(from, to, insert) {
        v.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length }, scrollIntoView: true, userEvent: 'input.dictation' })
        v.focus()
        return true
      } }
  }, { keep, note: true, disabled })
}

function Wave({ level }: { level: number[] }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx) return
    const w = el.clientWidth
    el.width = w * 2
    el.height = 60
    ctx.scale(2, 2)
    ctx.fillStyle = getComputedStyle(el).color
    ctx.lineWidth = 2.5
    ctx.lineCap = 'round'
    ctx.strokeStyle = ctx.fillStyle
    for (let i = 0; i * 8 < w - 3; i++) {
      const x = w - 3 - i * 8
      const h = (level[level.length - i - 1] || 0) * 12
      ctx.beginPath()
      ctx.moveTo(x, 15 - h)
      ctx.lineTo(x, 15 + Math.max(0.1, h))
      ctx.stroke()
    }
  }, [level])
  return <canvas className="voice-wave" ref={canvas} aria-label={t('실시간 음량', 'Live audio level')}/>
}

function VoiceInput({ target, note, finish }: { target: Capture; note: boolean; finish: (frame?: Frame) => void }) {
  const [frame, setFrame] = useState<Frame>({ phase: 'loading' })
  const [levels, setLevels] = useState<number[]>([])
  const [stopping, setStopping] = useState(false)
  const stopAction = useRef<() => void>(() => {})
  const latest = useRef(finish)
  const caption = useRef<HTMLDivElement>(null)
  useEffect(() => { latest.current = finish })
  useEffect(() => {
    const el = caption.current
    if (el) {
      const live = el.querySelector('span')
      if (live) el.scrollTop = live.offsetTop + live.offsetHeight - el.clientHeight
    }
  }, [frame.text])
  useEffect(() => {
    let done = false
    let started = false
    let finalizing = false
    activeSessions++
    function release() {
      if (done) return
      done = true
      activeSessions--
    }
    const session = record(f => {
      if (done) return
      if (f.phase === 'recording') started = true
      if (f.phase === 'final') { finalizing = true; setStopping(true) }
      if (f.phase === 'error' || f.phase === 'review') release()
      if (f.phase === 'review') latest.current(f)
      else setFrame(f)
    }, v => setLevels(a => [...a.slice(-149), v]))
    stopAction.current = () => { void session.stop() }
    const cancel = () => {
      if (done) return
      release()
      session.cancel()
      latest.current()
    }
    const hidden = () => {
      if (!document.hidden || done || finalizing) return
      if (started) void session.stop()
      else cancel()
    }
    window.addEventListener('hashchange', cancel)
    window.addEventListener('pagehide', cancel)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      release()
      session.cancel()
      window.removeEventListener('hashchange', cancel)
      window.removeEventListener('pagehide', cancel)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [target])
  const recording = frame.phase === 'recording'
  const stop = () => stopAction.current()
  const before = note ? '' : target.initial.slice(0, target.at)
  const after = note ? '' : target.initial.slice(target.at)
  return <div className="voice-panel" onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape' && !e.nativeEvent.isComposing) finish() }}>
    <div className="voice-caption" ref={caption} role="status">{before}<span>{frame.text || (recording ? t('듣고 있습니다…', 'Listening…') : frame.phase === 'final' ? t('전체 문장을 인식하고 있습니다…', 'Transcribing…') : t('마이크 준비 중…', 'Preparing microphone…'))}</span>{after}</div>
    <div className="voice-line">
      <IconButton type="button" aria-label={t('받아쓰기 취소','Cancel dictation')} onClick={() => finish()}>{Icon.x}</IconButton>
      {recording && <Wave level={levels}/>}
      {recording && <IconButton type="button" aria-label={t('정지하고 인식','Stop and transcribe')} disabled={stopping} onClick={stop}><span className="ac-stop-sq"/></IconButton>}
    </div>
  </div>
}
