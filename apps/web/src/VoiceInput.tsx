import { useEffect, useRef, useState } from 'react'
import { type DraftTarget, reviewedEdit, unitChoice } from './dictation'
import { Icon } from './icons'
import { t } from './i18n'
import { Button, IconButton, TextButton } from './parts/Button'
import { ListArea } from './parts/ListArea'
import './voiceInput.css'

type Frame = {
  phase: 'ready' | 'loading' | 'recording' | 'final' | 'review' | 'error' | 'cancel'
  text?: string
  level?: number
  warnings?: string[]
  raw?: string
  fix?: string
}

export const onLocalMac = () => typeof window !== 'undefined' && location.origin === 'http://127.0.0.1:5174'
  && window.top === window && /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints < 2

const endpoint = 'ws://127.0.0.1:51749'
const protocol = 'workbench-dictation-v1'

// Read only the native helper's status. Never send a recording command here.
export function useMicrophonePermission(enabled: boolean) {
  const [allowed, setAllowed] = useState(false)
  useEffect(() => {
    if (!enabled) return
    let probe: WebSocket | undefined
    const refresh = () => {
      if (document.hidden || probe) return
      const ws = new WebSocket(endpoint, protocol)
      probe = ws
      const timeout = window.setTimeout(() => ws.close(), 2500)
      let received = false
      ws.onmessage = event => {
        if (ws !== probe) return
        try {
          const state = JSON.parse(event.data)
          received = true
          setAllowed(state.phase === 'ready' && state.authorized === true)
        } finally { ws.close() }
      }
      ws.onclose = () => {
        clearTimeout(timeout)
        if (ws !== probe) return
        if (!received) setAllowed(false)
        probe = undefined
      }
    }
    refresh()
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    const timer = window.setInterval(refresh, 15000)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
      probe?.close()
      probe = undefined
    }
  }, [enabled])
  return enabled && allowed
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

export function VoiceInput({ target, blocked, example, finish }: { target: DraftTarget; blocked: boolean; example: boolean; finish: (text?: string, at?: number, send?: boolean) => void }) {
  const field = useRef<HTMLTextAreaElement>(null)
  const [canSend, setCanSend] = useState(false)
  const [frame, setFrame] = useState<Frame>({ phase: 'loading' })
  const [levels, setLevels] = useState<number[]>([])
  const [value, setValue] = useState('')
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
    const hidden = () => { if (document.hidden && recording) cancel() }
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
          const edit = reviewedEdit(target, target, f.text || '')
          if (!edit) { setFrame({ phase: 'error', text: t('인식된 말이 없습니다.', 'No speech recognized.') }); return }
          setValue(edit.value)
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
  const change = setValue
  const review = frame.phase === 'review'
  const recording = frame.phase === 'recording'
  const combined = (text: string) => reviewedEdit(target, target, text)?.value || target.initial
  const choice = unitChoice(frame.text || '', frame.fix)
  const original = combined(frame.text || '')
  const corrected = frame.fix ? combined(frame.fix) : ''
  const ready = !!value.trim()
  const choose = (word: string) => {
    if (!choice || (value !== original && value !== corrected)) return
    const at = target.at + choice.start
    setValue(original.slice(0, at) + word + original.slice(at + choice.from.length))
    requestAnimationFrame(() => {
      field.current?.focus()
      field.current?.setSelectionRange(at + word.length, at + word.length)
    })
  }
  useEffect(() => {
    if (!review) return
    const at = target.at + (frame.text?.length ?? 0)
    field.current?.focus()
    field.current?.setSelectionRange(at, at)
    const timer = window.setTimeout(() => setCanSend(true), 500)
    return () => clearTimeout(timer)
  }, [review, target, frame.text])
  const stop = () => {
    if (stopping || !recording) return
    setStopping(true)
    socket.current?.send('stop')
  }
  const accept = (send: boolean) => {
    if (ready && (!send || (canSend && !blocked))) finish(value, field.current?.selectionEnd ?? value.length, send)
  }
  return <div className="voice-panel" onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape' && !e.nativeEvent.isComposing) finish() }}>
    {review ? <>
      <ListArea ref={field} grow localOnly aria-label={t('받아쓴 글', 'Transcript')} rows={1} value={value} onText={change}/>
      {frame.raw && frame.raw !== frame.text && <details><summary>{t('인식 원문', 'Original transcript')}</summary><div>{frame.raw}</div></details>}
      {choice && (value === original || value === corrected)
        ? <div className="voice-choice" role="group" aria-label={t('단위 후보', 'Unit options')}>
          {[choice.from, choice.to].map(word => <Button sm type="button" key={word}
            aria-pressed={word === (value === original ? choice.from : choice.to)}
            onClick={() => choose(word)}>{word}</Button>)}
        </div>
        : frame.warnings?.length && value === original ? <div className="voice-warning">{frame.warnings.join(' · ')}</div> : null}
    </> : <div className="voice-caption" ref={caption} role="status">{target.initial.slice(0, target.at)}<span>{frame.text || (recording ? t('듣고 있습니다…', 'Listening…') : frame.phase === 'final' ? t('전체 문장을 인식하고 있습니다…', 'Transcribing…') : t('로컬 모델 준비 중 · Mac에서 녹음 시작을 확인하세요', 'Preparing · Confirm recording on your Mac'))}</span>{target.initial.slice(target.at)}</div>}
    <div className="voice-line">
      <IconButton sm type="button" aria-label={review ? t('받아쓰기 되돌리기','Undo dictation') : t('받아쓰기 취소','Cancel dictation')} data-tip={t('취소하고 폐기','Discard')} onClick={() => finish()}>{Icon.x}</IconButton>
      {recording ? <Wave level={levels}/> : <span style={{ flex: 1 }}/>}
      {recording && <IconButton type="button" aria-label={t('정지하고 인식','Stop and transcribe')} disabled={stopping} onClick={stop}><span className="ac-stop-sq"/></IconButton>}
      {review && <TextButton sm type="button" disabled={!ready} onClick={() => accept(false)}>{t('초안 유지','Keep draft')}</TextButton>}
      <button type="button" className="ac-send" disabled={review ? !ready || blocked || !canSend : !recording || stopping}
        aria-label={review ? t('보내기','Send') : t('정지 후 검토','Stop to review')}
        onClick={review ? () => accept(true) : stop}>{Icon.up}</button>
    </div>
  </div>
}
