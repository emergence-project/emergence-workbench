import type { BlockMark } from '@rw/core'
import { BlockMenus, type EditBlocks, type OtherBlocks } from './BlockMenu'
import { BlockMarks, type MarkedBlock } from './BlockMarks'
import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import type { RenderOptions } from './ObsidianMarkdown'
import { renderNote } from './noteRender'
import { loadPdfjs } from './pdfjs'
import { useRecordPaint } from './recordPaint'
import { useFigureZoom } from './figureZoom'
import { useLateFigures } from './lateFigures'

/**
 * 연구노트·보조 노트 읽기 화면: 개념노트처럼 그리고, 식·그림·절·표 번호와 \\ref·\\eqref, 각주, 그림(PDF도)을 더한다.
 * asset: 노트 폴더 안의 그림 주소 (없으면 파일 이름만 보인다)
 */
export function NoteMarkdown({ text, options, asset, title, onBlock, blockLabels = true, otherBlocks, openRef, onBlockHistory, onBlockDetail, blockMark }: {
  text: string; options: RenderOptions; asset?(name: string): string; title?: string
  /** 주면 블록의 띠에 ⋯ 메뉴를 둔다 (명세 123). 받은 고침을 노트의 글에 해서 저장한다 */
  onBlock?: EditBlocks
  /** 이 노트의 블록에 이름표를 새로 붙여도 되는지 */
  blockLabels?: boolean
  /** 참조로 고를 다른 노트의 블록과, 끼워 넣은 블록의 원래 자리 열기 (연구노트) */
  otherBlocks?: OtherBlocks
  openRef?(ref: string): void
  /** 블록 하나의 버전 기록 열기 */
  onBlockHistory?(b: BlockMark): void
  /** 블록 하나의 세부정보 열기 (n = 이 노트의 몇째 블록) */
  onBlockDetail?(n: number, label?: string): void
  /** 블록의 띠에 둘 확장의 표시 */
  blockMark?(at: MarkedBlock): ReactNode
}) {
  const html = useMemo(() => renderNote(text, options, asset, title), [text, options, asset, title])
  const ref = useRef<HTMLDivElement>(null)
  const openMark = useRecordPaint(ref, html)
  const zoom = useFigureZoom(ref, html)
  useLateFigures(ref, html)
  // 그림 PDF는 첫 쪽을 그린다
  useEffect(() => {
    let live = true
    // 그린 뒤와 화면이 바뀔 때 PDF 문서를 닫는다(닫지 않으면 다시 그릴 때마다 문서·워커 자원이 쌓인다)
    const tasks: { destroy: () => Promise<void> }[] = []
    for (const c of ref.current?.querySelectorAll<HTMLCanvasElement>('canvas.md-fig-pdf') ?? []) {
      void (async () => {
        let task: { destroy: () => Promise<void> } | undefined
        try {
          const pdfjs = await loadPdfjs()
          if (!live) return
          const loading = pdfjs.getDocument({ url: c.dataset.src! })
          task = loading
          tasks.push(loading)
          const doc = await loading.promise
          const page = await doc.getPage(1)
          const box = page.getViewport({ scale: 1 })
          const scale = Math.min(2, (c.parentElement?.clientWidth || 600) / box.width) * (window.devicePixelRatio || 1)
          const vp = page.getViewport({ scale })
          if (!live) return
          c.width = vp.width
          c.height = vp.height
          c.style.width = `${vp.width / (window.devicePixelRatio || 1)}px`
          await page.render({ canvas: c, canvasContext: c.getContext('2d')!, viewport: vp }).promise
        } catch {
          if (live) c.replaceWith(Object.assign(document.createElement('span'), { className: 'md-fig-missing', textContent: c.getAttribute('aria-label') ?? '' }))
        } finally { void task?.destroy() }
      })()
    }
    return () => { live = false; for (const task of tasks) void task.destroy() }
  }, [html])
  return <>
    <div className="ob-md" ref={ref} onClick={(event) => {
      if (openMark(event)) return
      if ((event.target as Element).closest('.ob-cite')) event.preventDefault()
      else zoom.onClick(event.target)
    }} onKeyDown={(event) => { openMark(event) }} dangerouslySetInnerHTML={{ __html: html }} />
    {zoom.gallery}
    {blockMark && <BlockMarks root={ref} html={html} text={text} mark={blockMark} />}
    {onBlock && <BlockMenus root={ref} html={html} text={text} edit={onBlock} canLabel={blockLabels} others={otherBlocks} openRef={openRef} onHistory={onBlockHistory} onDetail={onBlockDetail} />}
  </>
}
