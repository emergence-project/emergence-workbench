// The standalone build carries the PDF standard font data inside the file. The plain build reads
// js/data/*.afm through __dirname, which the bundled app (scripts/bundle-app.mjs) does not have.
import PDFDocument from 'pdfkit/js/pdfkit.standalone.js'
import SVGtoPDF from 'svg-to-pdfkit'

/**
 * SVG → PDF (명세 73). LaTeX는 SVG를 넣지 못해서, 작업물 라이브러리의 svg 그림을 컴파일 · 내보내기 때 PDF로 바꾼다.
 * - 순수 JS(pdfkit + svg-to-pdfkit)라 바깥 프로그램(inkscape · rsvg-convert)이 없어도 된다. 벡터는 그대로 옮긴다.
 * - 동기로 돈다: 그림을 모으는 figureEmbedResolver가 동기다.
 * - svg의 <text>는 PDF 기본 글꼴(Helvetica)로 그린다. 한글 글자는 깨질 수 있다(명세 73 「하지 않을 것」).
 */

/** 단위 하나의 pt 값 (CSS 단위: 1px = 0.75pt) */
const UNIT_PT: Record<string, number> = { '': 0.75, px: 0.75, pt: 1, pc: 12, mm: 72 / 25.4, cm: 72 / 2.54, in: 72 }
const DEFAULT_PT = { width: 300 * 0.75, height: 150 * 0.75 }

const attr = (tag: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`).exec(tag)?.[1]
function lengthPt(value: string | undefined): number | undefined {
  const m = value ? /^\s*([\d.]+(?:e[-+]?\d+)?)\s*(px|pt|pc|mm|cm|in)?\s*$/i.exec(value) : null
  if (!m) return undefined
  const n = Number(m[1]) * UNIT_PT[(m[2] ?? '').toLowerCase()]!
  return Number.isFinite(n) && n > 0 ? n : undefined
}

/** 맨 바깥 <svg>의 width · height(단위 포함)를 pt로. 없거나 %이면 viewBox(px로 봄), 그것도 없으면 CSS 기본 300×150px */
export function svgSizePt(svg: string): { width: number; height: number } {
  const tag = /<svg\b[^>]*>/i.exec(svg)?.[0]
  if (!tag) throw new Error('not an SVG document')
  const box = attr(tag, 'viewBox')?.trim().split(/[\s,]+/).map(Number)
  const view = box?.length === 4 && box[2]! > 0 && box[3]! > 0 ? { width: box[2]! * 0.75, height: box[3]! * 0.75 } : undefined
  let width = lengthPt(attr(tag, 'width')), height = lengthPt(attr(tag, 'height'))
  // 한쪽만 있으면 viewBox의 가로세로 비로 나머지를 정한다
  if (width && !height && view) height = width * view.height / view.width
  if (height && !width && view) width = height * view.width / view.height
  return width && height ? { width, height } : view ?? DEFAULT_PT
}

/** SVG 바이트 → PDF 바이트. SVG가 아니거나 svg-to-pdfkit이 읽지 못하면 던진다 */
export function svgToPdf(data: Buffer | string): Buffer {
  const svg = data.toString('utf8')
  const { width, height } = svgSizePt(svg)
  const doc = new PDFDocument({ autoFirstPage: false, compress: true, info: { Producer: 'research-workspace' } })
  doc.addPage({ size: [width, height], margin: 0 })
  let invalid = ''
  SVGtoPDF(doc, svg, 0, 0, {
    width, height, preserveAspectRatio: 'xMidYMid meet',
    // 읽지 못한 SVG(태그가 맞지 않음 · SVG가 아님)만 실패로 본다. 모르는 속성 같은 다른 경고는 그림을 그대로 둔다
    warningCallback: (w: string) => { if (/^parseXml: tag|does not look like a valid SVG/.test(w)) invalid ||= w },
  })
  if (invalid) throw new Error(invalid)
  doc.end()
  // end() 뒤 스트림 버퍼에 PDF가 모두 들어 있다. 'data' 사건은 다음 틱에 오므로 read()로 바로 꺼낸다
  const parts: Buffer[] = []
  for (let chunk = doc.read(); chunk !== null; chunk = doc.read()) parts.push(Buffer.from(chunk))
  const pdf = Buffer.concat(parts)
  if (!pdf.subarray(0, 5).equals(Buffer.from('%PDF-')) || !pdf.includes('%%EOF')) throw new Error('PDF was not complete')
  return pdf
}
