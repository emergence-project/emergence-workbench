// HTML 슬라이드의 글을 보던 자리에서 고친다 (12/27 시안 A). 슬라이드는 가둔 틀(서버 slideFrame.ts) 안에 있고 원본은 slideEdit.ts가 고친다.
// 도구(굵게 · 크기 · 색 · 되돌리기)는 위의 알약 막대에 있다 (OutputTab.tsx). 저장은 그 막대에서만: 틀의 말로는 저장하지 않는다
import { useEffect, useRef, useState } from 'react'
import { outputsApi, type OutputRow } from './api'
import type { OutputEdit } from './outputEdit'
import { applyChanges, readChange, readStyle, SIZE_MAX, SIZE_MIN, slideColors, slideTextName, slideTexts, stampSlides, type SlideChange, type SlideStyle } from './slideEdit'
import { Icon } from './icons'
import { t } from './i18n'
import { PillButton, PillColor } from './parts/PillBar'
import { WebPage } from './WebPage'

/** 작업물마다 마지막에 본 장: 「보기」와 「수정」을 오가도 같은 장에서 연다 (앱을 켜 둔 동안만) */
const places = new Map<string, number>()
const said = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && 'slides' in v ? { ...v } : null)
const keepPlace = (key: string, at: unknown) => { if (typeof at === 'number' && Number.isInteger(at) && at > 0 && at < 10_000) places.set(key, at) }

/** 「보기」: 보던 장에서 열고, 지금 장을 기억한다. url = 가둔 틀의 주소 (판이 바뀌면 key도 바꾼다) */
export function SlidePage({ rid, o, url, zoom }: { rid: string; o: OutputRow; url: string; zoom: number }) {
  const key = `${rid}/${o.id}`
  const frame = useRef<HTMLIFrameElement>(null)
  // 여는 때의 장만 주소에 적는다: 넘길 때마다 바뀌면 틀을 다시 읽는다
  const [src] = useState(() => `${url}&at=${places.get(key) ?? 0}`)
  useEffect(() => {
    const hear = (e: MessageEvent<unknown>) => {
      const from = e.source
      // 말은 감싼 쪽 안의 슬라이드가 보낸다
      if (from && 'parent' in from && frame.current && from.parent === frame.current.contentWindow) keepPlace(key, said(e.data)?.at)
    }
    window.addEventListener('message', hear)
    return () => window.removeEventListener('message', hear)
  }, [key])
  return <WebPage frame={frame} src={src} title={o.name} zoom={zoom} />
}

/** 막대의 도구가 쓰는 것: 지금 누른 글의 모양(없으면 null)과 되돌릴 수 */
export interface SlideNow { style: SlideStyle | null; undo: number; colors: string[]; send(m: { set: SlideStyle } | { undo: true }): void }

export function SlideEditor({ rid, o, e, zoom, onNow }: { rid: string; o: OutputRow; e: OutputEdit; zoom: number; onNow(now: SlideNow | null): void }) {
  const key = `${rid}/${o.id}`
  const frame = useRef<HTMLIFrameElement>(null)
  // 처음 연 글을 바탕으로 고친 글들만 갈아 끼운다: 틀은 고치는 동안 다시 읽지 않는다
  const [doc] = useState(() => { const html = e.text, texts = slideTexts(html); return { html, texts, colors: slideColors(html, texts) } })
  const latest = useRef({ e, onNow })
  latest.current = { e, onNow }
  useEffect(() => {
    const changes = new Map<number, SlideChange>()
    const send = (m: object) => frame.current?.contentWindow?.postMessage(m, '*')
    const hear = (ev: MessageEvent<unknown>) => {
      if (!frame.current || ev.source !== frame.current.contentWindow) return
      const m = said(ev.data), now = latest.current
      if (!m) return
      if (m.ready) { send({ page: stampSlides(doc.html, doc.texts), at: places.get(key) ?? 0 }); return }
      keepPlace(key, m.at)
      if ('undo' in m) now.onNow({ style: m.state ? readStyle(m.state) : null, undo: typeof m.undo === 'number' ? m.undo : 0, colors: doc.colors, send })
      const change = readChange(m.edit, doc.texts), text = change && doc.texts[change.n]
      if (!change || !text) return
      if (change.same) changes.delete(change.n)
      else changes.set(change.n, change)
      now.e.moved(slideTextName(doc.html, text), change.same)
      now.e.change(applyChanges(doc.html, doc.texts, changes))
    }
    window.addEventListener('message', hear)
    latest.current.onNow({ style: null, undo: 0, colors: doc.colors, send })
    return () => { window.removeEventListener('message', hear); latest.current.onNow(null) }
  }, [doc, key])
  return <WebPage frame={frame} src={outputsApi(rid).slideFrameUrl} title={o.name} zoom={zoom} />
}

const STEP = 2
/** 막대의 도구: 고른 글(고르지 않았으면 누른 글 전체)의 굵기 · 크기 · 색 */
export function SlideTools({ now }: { now: SlideNow | null }) {
  const s = now?.style, size = s?.size
  const set = (style: SlideStyle) => now?.send({ set: style })
  const resize = (d: number) => { if (size) set({ size: Math.min(SIZE_MAX, Math.max(SIZE_MIN, size + d))}) }
  const wait = t('먼저 고칠 글을 누르세요', 'Click the text to edit first')
  return <>
    <div className="pill-group"><PillButton ui="슬라이드 글 굵게" on={!!s?.bold} disabled={!s} tip={s ? t('굵게 (⌘B)', 'Bold (⌘B)') : wait} onClick={() => set({ bold: !s?.bold })}>{t('굵게', 'Bold')}</PillButton></div>
    <div className="pill-group">
      <PillButton icon ui="슬라이드 글 작게" disabled={!size || size <= SIZE_MIN} tip={t('글자 작게', 'Smaller text')} onClick={() => resize(-STEP)}>{Icon.minus}</PillButton>
      <span className="pill-size" title={t('글자 크기', 'Text size')}>{size ?? '–'}</span>
      <PillButton icon ui="슬라이드 글 크게" disabled={!size || size >= SIZE_MAX} tip={t('글자 크게', 'Larger text')} onClick={() => resize(STEP)}>{Icon.plus}</PillButton>
    </div>
    {!!now?.colors.length && <div className="pill-group pill-colors" role="group" aria-label={t('글자 색: 이 슬라이드가 쓰는 색', 'Text color: colors this deck uses')} data-ui="슬라이드 글 색">
      {now.colors.map((c, i) => <PillColor key={c} color={c} on={s?.color === c} disabled={!s} tip={s ? t(`글자 색 ${i + 1}: 이 슬라이드가 쓰는 색`, `Text color ${i + 1}: used in this deck`) : wait} onClick={() => set({ color: c })} />)}
    </div>}
    <div className="pill-group"><PillButton icon ui="슬라이드 되돌리기" disabled={!now?.undo} tip={t('되돌리기 (⌘Z)', 'Undo (⌘Z)')} onClick={() => now?.send({ undo: true })}>{Icon.revert}</PillButton></div>
  </>
}
