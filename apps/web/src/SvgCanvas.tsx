// svg 작업물 편집의 그림 쪽 (명세 122): 레전드와 글을 끌고, 글을 두 번 눌러 고친다. 그림은 가둔 틀(서버 svgFrame.ts) 안에 있고 원본은 svgEdit.ts가 고친다
import { useEffect, useRef, useState } from 'react'
import { outputsApi, type OutputRow } from './api'
import { moveSvg, setSvgText, svgTags } from './svgEdit'
import { t } from './i18n'

/** 이보다 크면 끌지 않고 그림만 보인다 (글자마다 다시 읽는다) */
const MAX = 3 * 1024 * 1024
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isPlace = (v: unknown): v is number => Number.isInteger(v)
type Said = Record<string, unknown>
const said = (v: unknown): Said | null => (typeof v === 'object' && v !== null && 'svgFrame' in v ? { ...v } : null)

export function SvgCanvas({ rid, o, text, onChange, onKey }: { rid: string; o: OutputRow; text: string; onChange(next: string, name?: string): void; onKey(key: string, shift: boolean): void }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [ready, setReady] = useState(false)
  const [seen, setSeen] = useState<{ items: number; shapes: boolean; bad: boolean } | null>(null)
  const phone = typeof matchMedia !== 'undefined' && matchMedia('(max-width: 600px)').matches
  const drag = !phone && text.length <= MAX
  const now = useRef({ text, onChange, onKey, ok: false })
  now.current = { ...now.current, text, onChange, onKey }
  useEffect(() => {
    const hear = (e: MessageEvent<unknown>) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return
      const m = said(e.data), at = now.current
      if (!m) return
      if (m.ready) setReady(true)
      else if (m.bad) { at.ok = false; setSeen({ items: 0, shapes: false, bad: true }) }
      // 틀이 센 요소 수와 원본의 태그 수가 다르면(정의한 글자가 요소로 풀리는 svg) 어느 것인지 알 수 없어 고치지 않는다
      else if (isNum(m.count)) { at.ok = m.count === svgTags(at.text).length; setSeen({ items: at.ok && isNum(m.items) ? m.items : 0, shapes: m.shapes === true, bad: false }) }
      else if (typeof m.key === 'string') at.onKey(m.key, m.shift === true)
      else if (at.ok && Array.isArray(m.move) && m.move.every(isPlace) && isNum(m.dx) && isNum(m.dy)) {
        const next = moveSvg(at.text, m.move, m.dx, m.dy)
        if (next !== at.text) at.onChange(next, m.kind === 'legend' ? t('레전드', 'legend') : typeof m.name === 'string' ? m.name.slice(0, 40) : undefined)
      } else if (at.ok && isPlace(m.text) && typeof m.value === 'string') {
        const next = setSvgText(at.text, m.text, m.value.slice(0, 500))
        if (next !== at.text) at.onChange(next, m.value.slice(0, 40))
      }
    }
    window.addEventListener('message', hear)
    return () => window.removeEventListener('message', hear)
  }, [])
  useEffect(() => { if (ready) frame.current?.contentWindow?.postMessage({ svg: text }, '*') }, [ready, text])
  if (!drag) return <div className="text-edit-pv" data-ui="작업물 원본 미리 보기"><img alt={o.name} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`} /></div>
  return <div className="text-edit-pv svg-pv" data-ui="작업물 원본 미리 보기">
    <iframe ref={frame} data-ui="svg 끌기 틀" title={o.name} src={outputsApi(rid).svgFrameUrl} sandbox="allow-scripts" referrerPolicy="no-referrer" />
    {seen && <p className={`${seen.bad ? 'err' : 'muted'} tikz-note`}>{seen.bad ? t('원본이 올바른 svg가 아닙니다. 앞 그림을 그대로 둡니다', 'The source is not a valid svg. The last picture stays')
      : !seen.items ? t('끌 수 있는 레전드나 글이 없습니다', 'There is no legend or text to drag')
      : seen.shapes ? t('레전드와 글을 끌어 옮깁니다. 이 그림은 글이 도형으로 저장되어 글을 고치지 못합니다 (matplotlib은 svg.fonttype을 none으로 저장)', 'Drag the legend or text. The words here are shapes, not text, so they cannot be edited (in matplotlib, save with svg.fonttype none)')
      : t('레전드와 글을 끌어 옮기고, 글을 두 번 눌러 고칩니다', 'Drag the legend or text, and double-click text to edit it')}</p>}
  </div>
}
