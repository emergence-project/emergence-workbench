import { DictationText } from '@rw/core/contract/dictation'
import { BY_USER, json, req } from '../../api/http'
import { t } from '../../i18n'

const rate = 16000
export type Caption = { phase: 'loading' | 'recording' | 'final' | 'review' | 'error'; text?: string; fix?: string; incomplete?: boolean }
const processor = `
class Input extends AudioWorkletProcessor {
  process(inputs) {
    const frame = inputs[0][0]
    if (frame) this.port.postMessage(frame)
    return true
  }
}
registerProcessor('workbench-input', Input)`

// A one-second overlap gives both windows context. Only compare words at the seam.
export function joinWords(prefix: string, next: string) {
  if (!prefix || !next) return prefix + next
  const a = prefix.slice(-160).split(/\s+/), b = next.split(/\s+/)
  const key = (word: string) => word.toLowerCase().replace(/[.,!?。]+$/u, '')
  for (let n = Math.min(a.length, b.length, 12); n > 0; n--) {
    if (a.slice(-n).every((word,i) => key(word) && key(word) === key(b[i] ?? ''))) return [prefix, b.slice(n).join(' ')].filter(Boolean).join(' ')
  }
  return prefix + ' ' + next
}

export function record(show: (f: Caption) => void, level: (v: number) => void) {
  const abort = new AbortController()
  const pcm = new Float32Array(24 * rate)
  let count = 0, confirmed = '', corrected = '', partial = '', fix = ''
  let stream: MediaStream | undefined, context: AudioContext | undefined, node: AudioWorkletNode | undefined
  let timer: number | undefined, busy: Promise<void> | undefined
  let ended = false, recording = false, lost = false
  function release() {
    recording = false
    window.clearInterval(timer)
    node?.port.close()
    node?.disconnect()
    stream?.getTracks().forEach(track => track.stop())
    stream = undefined
    if (context && context.state !== 'closed') void context.close()
    context = undefined
  }
  function cancel() {
    ended = true
    abort.abort()
    release()
    pcm.fill(0)
    confirmed = corrected = partial = fix = ''
  }
  function error(message: string) {
    if (ended) return
    const text = [message, partial || confirmed].filter(Boolean).join('\n')
    cancel()
    show({ phase: 'error', text })
  }
  async function decode(final: boolean) {
    const seal = !final && count >= rate * 12
    let end = seal ? rate * 12 : count
    if (seal) {
      for (let i = end; i >= rate * 9; i -= 1600) {
        if (pcm.subarray(i - 1600, i).every(v => Math.abs(v) < 0.004)) { end = i; break }
      }
    }
    if (!end) return
    const copy = pcm.slice(0, end)
    try {
      const res = await req('/api/dictation/transcribe', {
        method: 'POST', headers: { ...BY_USER, 'content-type': 'application/octet-stream' },
        signal: abort.signal, body: copy.buffer, cache: 'no-store',
      })
      const value = DictationText.parse(await json(res))
      if (ended) return
      if (seal) {
        const skip = end - rate
        pcm.copyWithin(0, skip, count)
        count -= skip
        pcm.fill(0, count)
      }
      partial = joinWords(confirmed, value.text)
      const candidate = joinWords(corrected, value.fix || value.text)
      fix = candidate === partial ? '' : candidate
      if (seal) { confirmed = partial; corrected = candidate }
      if (recording) show({ phase: 'recording', text: partial })
    } finally { copy.fill(0) }
  }
  async function stop() {
    if (!recording || ended) return
    release()
    show({ phase: 'final', text: partial })
    try {
      await busy
      if (ended) return
      await decode(true)
      if (ended) return
      if (!partial) { error(t('인식된 말이 없습니다.', 'No speech recognized.')); return }
      const result: Caption = { phase: 'review', text: partial, fix, incomplete: lost }
      cancel()
      show(result)
    } catch (e) { error(e instanceof Error ? e.message : t('인식 실패', 'Transcription failed')) }
  }
  function preview() {
    if (busy || ended || !recording || !count) return
    busy = decode(false).catch(e => error(e instanceof Error ? e.message : t('인식 실패', 'Transcription failed'))).finally(() => { busy = undefined })
  }
  async function start() {
    if (ended) return
    try {
      if (document.hidden) throw Error()
      context = new AudioContext({ sampleRate: rate })
      if (context.sampleRate !== rate || !context.audioWorklet) throw Error()
      const pending = context.resume().then(() => true, () => false)
      const mic = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } })
      if (ended) { mic.getTracks().forEach(track => track.stop()); return }
      stream = mic
      const url = URL.createObjectURL(new Blob([processor], { type: 'text/javascript' }))
      try { await context.audioWorklet.addModule(url); if (!await pending) throw Error() } finally { URL.revokeObjectURL(url) }
      if (ended) return
      node = new AudioWorkletNode(context, 'workbench-input')
      let last = 0
      node.port.onmessage = ({data}: MessageEvent<Float32Array>) => {
        if (!recording) return
        if (count + data.length > pcm.length) { lost = true; void stop(); return }
        pcm.set(data, count)
        count += data.length
        if (performance.now() - last > 50) {
          last = performance.now()
          const rms = Math.sqrt(data.reduce((v,x) => v+x*x,0)/data.length)
          level(Math.max(0, Math.min(1, (20*Math.log10(rms+1e-6)+58)/46)))
        }
        data.fill(0)
      }
      stream.getAudioTracks()[0]?.addEventListener('ended', () => { lost = true; void stop() })
      node.onprocessorerror = () => { lost = true; void stop() }
      context.createMediaStreamSource(stream).connect(node)
      node.connect(context.destination)
      recording = true
      show({ phase: 'recording' })
      timer = window.setInterval(preview, 850)
    } catch { error(t('마이크 권한과 입력 장치를 확인하세요.', 'Check microphone access and input device.')) }
  }
  // React strict-mode cleanup can happen before the initial microtask.
  queueMicrotask(() => { void start() })
  return { stop, cancel }
}
