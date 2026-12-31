import type { EditorView } from '@codemirror/view'
import { flushSync } from 'react-dom'
import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import { type DraftTarget, reviewedEdit, voiceChoices, type VoiceChoice, useDictationEnabled } from './dictation'
import { Icon } from './icons'
import { t } from './i18n'
import { Segmented } from './parts/Segmented'
import { IconButton } from './parts/Button'
import { applyEdit } from './listInput'
import { bulletsToMarkdown } from '@rw/core'
import './voiceInput.css'

type Frame = {
  phase: 'ready' | 'loading' | 'recording' | 'final' | 'review' | 'error' | 'cancel'
  text?: string
  level?: number
  fix?: string
}

export const onLocalMac = () => typeof window !== 'undefined' && location.origin === 'http://127.0.0.1:5174'
  && window.top === window && /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints < 2

const endpoint = 'ws://127.0.0.1:51749'
const protocol = 'workbench-dictation-v1'

// Read only the native helper's status. Never send a recording command here.
let allowed = false
const listeners = new Set<() => void>()
let closeProbe: (() => void) | undefined
function subscribe(notify: () => void) {
  listeners.add(notify)
  if (listeners.size === 1) {
    let probe: WebSocket | undefined
    const refresh = () => {
      if (document.hidden || probe) return
      const ws = new WebSocket(endpoint, protocol)
      probe = ws
      let granted = false
      const timeout = window.setTimeout(() => ws.close(), 2500)
      ws.onmessage = event => {
        try {
          const state = JSON.parse(event.data)
          granted = state.phase === 'ready' && state.authorized === true
        } catch { granted = false }
        ws.close()
      }
      ws.onclose = () => {
        clearTimeout(timeout)
        if (ws !== probe) return
        probe = undefined
        allowed = granted
        listeners.forEach(listener => listener())
      }
    }
    refresh()
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    const timer = window.setInterval(refresh, 15000)
    closeProbe = () => {
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
      probe?.close()
      probe = undefined
      allowed = false
    }
  }
  return () => {
    listeners.delete(notify)
    if (!listeners.size) closeProbe?.()
  }
}
const idle = () => () => {}
const denied = () => false
function Microphone({ start, disabled }: { start: () => void; disabled: boolean }) {
  const authorized = useSyncExternalStore(disabled ? idle : subscribe, () => allowed, denied)
  return <IconButton sm className="voice-mic" muted={!authorized} type="button" disabled={disabled}
    data-tip={authorized ? t('받아쓰기 · 최대 30초','Dictate · 30 seconds') : t('받아쓰기 · 마이크 권한 필요 또는 보조 앱 꺼짐','Dictate · Check permission or companion')}
    aria-label={t('받아쓰기','Dictate')} onMouseDown={event => event.preventDefault()} onClick={start}>{Icon.mic}</IconButton>
}

type Cursor = {
  node: HTMLElement
  initial: string
  at: number
  replace: (from: number, to: number, insert: string) => boolean
}
type Capture = DraftTarget & { node: HTMLElement; example: boolean }
type Options = { keep?: string; disabled?: boolean; note?: boolean }
function useVoiceEditor(read: () => Cursor | null, { keep, disabled = false, note = false }: Options) {
  const enabled = useDictationEnabled() && onLocalMac()
  const [capture, setCapture] = useState<Capture | null>(null)
  const [notice, setNotice] = useState('')
  const [offer, setOffer] = useState<{ target: Capture; items: (VoiceChoice & { word: string })[] } | null>(null)
  useEffect(() => {
    const reset = () => { setCapture(null); setOffer(null); setNotice('') }
    reset()
    window.addEventListener('hashchange', reset)
    return () => window.removeEventListener('hashchange', reset)
  }, [keep, enabled, disabled])
  const start = (example = false) => {
    if (!enabled || disabled || capture) return
    const cursor = read()
    if (!cursor) return
    const { initial, at, node } = cursor
    setNotice('')
    setOffer(null)
    setCapture({ example, initial, at, node, keep, route: location.hash })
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
    const items = voiceChoices(addition, frame.fix).map(item => ({ ...item, word: item.from }))
    if (items.length) setOffer({ items, target: { ...capture, initial: edit.value } })
  }
  const choose = (index: number, word: string) => {
    const item = offer?.items[index]
    if (!offer || !item || word === item.word) return
    const { target, items } = offer
    const start = target.at + item.start
    const end = start + item.word.length
    if (!current(target)?.replace(start, end, word)) { setOffer(null); return }
    const delta = word.length - item.word.length
    setOffer({
      items: items.map((entry, i) => i === index ? { ...entry, word } : i < index ? entry : { ...entry, start: entry.start + delta }),
      target: { ...target, initial: target.initial.slice(0, start) + word + target.initial.slice(end) },
    })
  }
  const clear = () => { setOffer(null); setNotice('') }
  return {
    active: !!capture && enabled && !disabled, start, clear,
    mic: enabled && !capture ? <Microphone start={() => start()} disabled={disabled}/> : null,
    panel: capture && enabled && !disabled ? <VoiceInput target={capture} note={note} finish={finish}/> : null,
    result: !enabled || disabled ? null : notice ? <div className="voice-warning" role="status">{notice}</div> :
      offer && offer.target.keep === keep ? <div className="voice-choices">
        {offer.items.map((item, i) => {
          const label = item.kind === 'number' ? t('숫자', 'Number') : t('시간 단위', 'Time unit')
          return <div className="voice-choice" key={i}>
            <span>{label}</span>
            <Segmented small role="group" aria-label={label}>
              {[item.from, item.to].map(word => <button type="button" key={word} className={word === item.word ? 'on' : ''}
                aria-pressed={word === item.word} onClick={() => choose(i, word)}>
                <span aria-hidden>{Icon.check}</span>{word}
              </button>)}
            </Segmented>
          </div>
        })}
        <IconButton sm muted type="button" aria-label={t('후보 닫기', 'Dismiss suggestions')} onClick={clear}>{Icon.x}</IconButton>
      </div> : null,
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
  const { example } = target
  const [frame, setFrame] = useState<Frame>({ phase: 'loading' })
  const [levels, setLevels] = useState<number[]>([])
  const [stopping, setStopping] = useState(false)
  const socket = useRef<WebSocket | null>(null)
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
    const ws = new WebSocket(endpoint, protocol)
    socket.current = ws
    let done = false
    let recording = false
    const cancel = () => { done = true; ws.close(); latest.current() }
    const hidden = () => { if (document.hidden) cancel() }
    const fail = () => {
      if (done) return
      done = true
      ws.close()
      setFrame({ phase: 'error', text: t('Mac의 응용 프로그램에서 Workbench Dictation을 열고 다시 시도하세요.', 'Open Workbench Dictation in Applications and retry.') })
    }
    const timeout = window.setTimeout(fail, 65000)
    ws.onclose = fail
    ws.onmessage = event => {
      if (done) return
      let f: Frame
      try { f = JSON.parse(event.data) } catch { fail(); return }
      if (f.phase === 'ready') { ws.send(example ? 'example' : 'start'); return }
      if (f.phase === 'cancel') { cancel(); return }
      recording = f.phase === 'recording'
      if (recording) {
        if (document.hidden) { cancel(); return }
        setLevels(a => [...a.slice(-149), Math.max(0, Math.min(1, f.level || 0))])
      }
      if (f.phase === 'review' || f.phase === 'error') {
        done = true
        ws.close()
        if (f.phase === 'review') {
          if (!f.text?.trim()) { setFrame({ phase: 'error', text: t('인식된 말이 없습니다.', 'No speech recognized.') }); return }
          latest.current(f)
          return
        }
      }
      setFrame(f)
    }
    window.addEventListener('hashchange', cancel)
    window.addEventListener('pagehide', cancel)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      done = true
      clearTimeout(timeout)
      window.removeEventListener('hashchange', cancel)
      window.removeEventListener('pagehide', cancel)
      document.removeEventListener('visibilitychange', hidden)
      ws.close()
    }
  }, [example, target])
  const recording = frame.phase === 'recording'
  const stop = () => {
    if (stopping || !recording) return
    setStopping(true)
    socket.current?.send('stop')
  }
  const before = note ? '' : target.initial.slice(0, target.at)
  const after = note ? '' : target.initial.slice(target.at)
  return <div className="voice-panel" onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape' && !e.nativeEvent.isComposing) finish() }}>
    <div className="voice-caption" ref={caption} role="status">{before}<span>{frame.text || (recording ? t('듣고 있습니다…', 'Listening…') : frame.phase === 'final' ? t('전체 문장을 인식하고 있습니다…', 'Transcribing…') : t('로컬 모델 준비 중 · Mac에서 녹음 시작을 확인하세요', 'Preparing · Confirm recording on your Mac'))}</span>{after}</div>
    <div className="voice-line">
      <IconButton sm type="button" aria-label={t('받아쓰기 취소','Cancel dictation')} onClick={() => finish()}>{Icon.x}</IconButton>
      {recording && <Wave level={levels}/>}
      {recording && <IconButton type="button" aria-label={t('정지하고 인식','Stop and transcribe')} disabled={stopping} onClick={stop}><span className="ac-stop-sq"/></IconButton>}
      {!note && <button type="button" className="ac-send" disabled={!recording || stopping}
        aria-label={t('정지 후 수정','Stop to edit')} onClick={stop}>{Icon.up}</button>}
    </div>
  </div>
}
