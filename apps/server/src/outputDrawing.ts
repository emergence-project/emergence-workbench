// 작업물 탭의 tikz 그림 (명세 122): 설정의 TeX 엔진으로 PDF 한 쪽을 그리고, 이름 붙인 자리가 그림의 어디인지 함께 돌려준다.
// 공용 그림(figures.ts)과 달리 dvisvgm을 쓰지 않는다: 기본 TeX(BasicTeX)에 없고, 자리는 TeX가 적은 쪽 좌표에서 바로 읽는다
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { maskTexComments, tikzPoints, type TikzPoint } from '@rw/core'
import type { OutputDrawing } from '@rw/core/contract/outputs'
import { runTikz, tikzDocument, withTikzSlot, type TikzSetup } from './figures.js'
import { t } from './i18n.js'
import { boxFailed, boxFailedText, withOutside } from './texBox.js'
import { WorkbenchError } from './workbench.js'

/** 자리를 rwpos.txt에 적는 명령. 값은 그림 안 좌표(pt)이고, 그림 원점의 쪽 자리만 쪽을 내보낼 때 적는다 (돌린 그림에서도 맞게) */
const PROBE = String.raw`\ifdefined\directlua\let\rwsave\savepos\let\rwpx\lastxpos\let\rwpy\lastypos\let\rwpw\pagewidth\let\rwph\pageheight\else\let\rwsave\pdfsavepos\let\rwpx\pdflastxpos\let\rwpy\pdflastypos\let\rwpw\pdfpagewidth\let\rwph\pdfpageheight\fi
\makeatletter
\newwrite\rwout\AtBeginDocument{\immediate\openout\rwout=rwpos.txt\relax}
\def\rwput#1#2{\begingroup\pgfpointtransformed{#2}\immediate\write\rwout{#1 \the\pgf@x\space\the\pgf@y}\endgroup}
\def\rwname#1#2{\@ifundefined{pgf@sh@ns@#1}{}{\begingroup\pgftransformreset\rwput{n #2}{\pgfpointanchor{#1}{center}}\endgroup}}
\def\rwframe#1{\rwput{o #1}{\pgfpointxy{0}{0}}\rwput{x #1}{\pgfpointxy{1}{0}}\rwput{y #1}{\pgfpointxy{0}{1}}\begingroup\pgfinterruptboundingbox\pgftransformreset\pgftext[at=\pgfpointorigin,left,base]{\rwsave\write\rwout{p #1 \the\rwpx\space\the\rwpy\space\the\rwpw\space\the\rwph\space\number\c@page}}\endpgfinterruptboundingbox\endgroup}
\makeatother
`

/** 자리를 적는 명령을 넣은 문서와, 그림마다 든 자리. 넣을 자리가 없으면 null */
export function probed(doc: string): { doc: string; points: { p: TikzPoint; pic: number }[] } | null {
  const masked = maskTexComments(doc), begin = masked.indexOf('\\begin{document}')
  if (begin < 0) return null
  const ends = [...masked.matchAll(/\\end\s*\{tikzpicture\}/g)].map((m) => m.index)
  const points = tikzPoints(doc).flatMap((p) => { const pic = ends.findIndex((e) => e > p.at); return pic >= 0 && p.at > begin ? [{ p, pic }] : [] })
  if (!points.length) return null
  let out = doc
  for (let k = ends.length - 1; k >= 0; k--) {
    const mine = points.flatMap((x, i) => (x.pic === k ? [`\\rwname{${x.p.name}}{${i}}`] : []))
    if (mine.length) out = `${out.slice(0, ends[k])}${mine.join('')}\\rwframe{${k}}${out.slice(ends[k])}`
  }
  return { doc: out.slice(0, begin) + PROBE + out.slice(begin), points }
}

/** rwpos.txt → 그림 폭 · 높이의 몫. 안쪽 scope가 옮기거나 돌린 자리는 끌어도 숫자와 맞지 않아 뺀다 */
export function readPlaces(text: string, points: { p: TikzPoint; pic: number }[]): OutputDrawing['points'] {
  const got = new Map(text.split('\n').map((l) => l.trim().split(' ')).filter((w) => w.length > 3 || w[0] === 'p').map(([k, i, ...v]) => [`${k}${i}`, v.map(parseFloat)]))
  return points.flatMap(({ p, pic }, i) => {
    const n = got.get(`n${i}`), o = got.get(`o${pic}`), ex = got.get(`x${pic}`), ey = got.get(`y${pic}`), page = got.get(`p${pic}`)
    if (!n || !o || !ex || !ey || !page || page[4] !== 1) return []
    const [px = 0, py = 0, w = 0, h = 0] = page, [nx = 0, ny = 0] = n, [ox = 0, oy = 0] = o
    const ax = (ex[0] ?? 0) - ox, ay = (ex[1] ?? 0) - oy, bx = (ey[0] ?? 0) - ox, by = (ey[1] ?? 0) - oy
    const off = Math.hypot(ox + p.x * ax + p.y * bx - nx, oy + p.x * ay + p.y * by - ny)
    if (!(off < 0.5) || !(w > 0) || !(h > 0) || Math.abs(ax * by - ay * bx) < 1e-6) return []
    const unit: OutputDrawing['points'][number]['unit'] = [ax / w, -ay / h, bx / w, -by / h]
    return [{ name: p.name, left: (px / 65536 + nx) / w, top: 1 - (py / 65536 + ny) / h, unit }]
  })
}

const KEEP = 24
const drawn = new Map<string, Promise<OutputDrawing>>()
/** 같은 글은 다시 그리지 않는다 (최근 24개, 서버를 끄면 사라진다) */
export function outputDrawing(src: string, setup: TikzSetup): Promise<OutputDrawing> {
  const key = crypto.createHash('sha1').update(setup.key).update('\0').update(src).digest('hex')
  const had = drawn.get(key)
  if (had) { drawn.delete(key); drawn.set(key, had); return had }
  const work = draw(src, setup)
  drawn.set(key, work)
  // 실패는 기억하지 않는다: TeX를 설치한 뒤 다시 열면 그린다
  work.catch(() => { drawn.delete(key) })
  while (drawn.size > KEEP) { const old = drawn.keys().next().value; if (old === undefined) break; drawn.delete(old) }
  return work
}

async function draw(src: string, setup: TikzSetup): Promise<OutputDrawing> {
  const plain = tikzDocument(src, setup.preambles.map((p) => p.file), '')
  const probe = probed(plain)
  if (probe) {
    try {
      const r = await compile(probe.doc, setup)
      return { pdf: r.pdf, points: readPlaces(r.places, probe.points) }
    } catch { /* 원본의 잘못이거나 자리 적는 명령과 부딪힘: 원본 그대로 다시 그려 원본의 오류만 알린다 */ }
  }
  return { pdf: (await compile(plain, setup, plain.slice(0, Math.max(0, plain.indexOf(src))).split('\n').length - 1)).pdf, points: [] }
}

/** ahead: 원본 앞에 앱이 붙인 줄 수. 오류의 줄 번호를 원본의 것으로 바꾼다 */
async function compile(doc: string, setup: TikzSetup, ahead = 0): Promise<{ pdf: string; places: string }> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-draw-'))
  const read = (f: string) => { try { return fs.readFileSync(path.join(dir, f), 'utf8') } catch { return '' } }
  try {
    fs.writeFileSync(path.join(dir, 'fig.tex'), doc)
    for (const p of setup.preambles) {
      fs.mkdirSync(path.dirname(path.join(dir, p.file)), { recursive: true })
      fs.copyFileSync(p.abs, path.join(dir, p.file))
    }
    await withTikzSlot(() => runTikz(setup.engine, ['-interaction=nonstopmode', '-halt-on-error', '-no-shell-escape', 'fig.tex'], dir, setup.readable))
    return { pdf: fs.readFileSync(path.join(dir, 'fig.pdf')).toString('base64'), places: read('rwpos.txt') }
  } catch (e) {
    const log = read('fig.log'), code = e instanceof Error && 'code' in e ? e.code : undefined
    const said = /^! .*$/m.exec(log)?.[0], line = said && withOutside(said, dir, [dir, ...(setup.readable ?? [])]), near = /^l\.(\d+) (.*)$/m.exec(log), at = Number(near?.[1]) - ahead
    // 앱이 붙인 앞부분에서 난 오류(standalone 없음 등)는 원본의 줄이 아니다: 「원본 -5번째 줄」이 보였다 (12/26)
    const why = line ? [line, near && at > 0 && t(`원본 ${at}번째 줄: ${near[2]}`, `source line ${at}: ${near[2]}`)].filter(Boolean).join(' · ') : boxFailed(code) ? boxFailedText() : code === 'ENOENT' ? t(`TeX(${setup.engine})가 없음`, `TeX (${setup.engine}) is not installed`) : log.split('\n').slice(-6).join('\n') || String(e)
    throw new WorkbenchError(422, t(`tikz 그림을 그리지 못했습니다: ${why}`, `Could not draw the tikz figure: ${why}`))
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}
