import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'
import { useTikzRunner, type TikzSetup } from './figures.js'
import { outputDrawing, probed, readPlaces } from './outputDrawing.js'

const setup: TikzSetup = { engine: 'pdflatex', preambles: [], key: 'k' }
const SRC = '\\begin{tikzpicture}\n\\coordinate (a) at (0,2);\n% \\end{tikzpicture}\n\\coordinate (b) at (3,-1);\n\\draw (a) -- (b);\n\\end{tikzpicture}'
const POS = 'n 0 0.0pt 56.9pt\nn 1 85.35pt -28.45pt\no 0 0.0pt 0.0pt\nx 0 28.45pt 0.0pt\ny 0 0.0pt 28.45pt\np 0 655360 2621440 100.0pt 200.0pt 1\n'
afterEach(() => useTikzRunner(null))

describe('tikz 작업물 그리기', () => {
  it('자리 적는 명령은 진짜 그림 끝에 넣고 원본 줄은 그대로다', () => {
    const doc = `\\documentclass{standalone}\n\\begin{document}\n${SRC}\n\\end{document}`
    const got = probed(doc)!
    expect(got.points.map((x) => [x.p.name, x.pic])).toEqual([['a', 0], ['b', 0]])
    expect(got.doc).toContain('\\draw (a) -- (b);\n\\rwname{a}{0}\\rwname{b}{1}\\rwframe{0}\\end{tikzpicture}')
    expect(probed(doc.replaceAll('\\coordinate', '\\path coordinate'))).toBeNull()
  })
  it('쪽 좌표를 그림 폭 · 높이의 몫으로 바꾸고, 숫자와 맞지 않는 자리(안쪽 scope)는 뺀다', () => {
    const pts = probed(`\\begin{document}${SRC}`)!.points
    const [a, b] = readPlaces(POS, pts)
    expect(a).toMatchObject({ name: 'a', left: 0.1 })
    expect(a!.top).toBeCloseTo(1 - (40 + 56.9) / 200)
    expect(b!.left).toBeCloseTo(0.9535)
    expect(b!.unit[0]).toBeCloseTo(0.2845)
    expect(b!.unit[3]).toBeCloseTo(-28.45 / 200)
    expect(readPlaces(POS.replace('85.35pt', '99pt'), pts).map((p) => p.name)).toEqual(['a'])
    expect(readPlaces('', pts)).toEqual([])
  })
  it('자리 적는 명령 때문에 실패하면 원본만으로 그린다. 같은 글은 한 번만', async () => {
    let runs = 0
    useTikzRunner(async (_c, _a, cwd) => {
      runs++
      if (fs.readFileSync(path.join(cwd, 'fig.tex'), 'utf8').includes('rwout')) throw new Error('x')
      fs.writeFileSync(path.join(cwd, 'fig.pdf'), 'PDF')
    })
    expect(await outputDrawing(SRC, setup)).toEqual({ pdf: Buffer.from('PDF').toString('base64'), points: [] })
    await outputDrawing(SRC, setup)
    expect(runs).toBe(2)
  })
  it('원본의 오류는 줄과 함께 알리고, 실패는 기억하지 않는다', async () => {
    let runs = 0
    useTikzRunner(async (_c, _a, cwd) => { runs++; fs.writeFileSync(path.join(cwd, 'fig.log'), '! Undefined control sequence.\nl.7 \\oops\n'); throw new Error('x') })
    await expect(outputDrawing('\\oops', setup)).rejects.toThrow('! Undefined control sequence. · 원본 1번째 줄: \\oops')
    await expect(outputDrawing('\\oops', setup)).rejects.toThrow()
    expect(runs).toBe(2)
  })
  it('앱이 붙인 앞부분에서 난 오류에는 원본의 줄을 적지 않는다', async () => {
    useTikzRunner(async (_c, _a, cwd) => { fs.writeFileSync(path.join(cwd, 'fig.log'), "! LaTeX Error: File `standalone.cls' not found.\nl.2 \\usepackage\n"); throw new Error('x') })
    const said = await outputDrawing('\\draw (0,0);', setup).then(() => '', (e: Error) => e.message)
    expect(said).toContain('standalone.cls')
    expect(said).not.toContain('원본')
  })
  // TeX와 standalone이 있는 컴퓨터에서만: 늘리고 돌린 그림에서도 자리가 맞는지
  const tex = (() => { try { execFileSync('kpsewhich', ['standalone.cls'], { stdio: 'ignore' }); execFileSync('pdflatex', ['--version'], { stdio: 'ignore' }); return true } catch { return false } })()
  it.runIf(tex)('진짜 TeX로 그린다', async () => {
    const r = await outputDrawing('\\begin{tikzpicture}[scale=1.5,rotate=10]\n\\coordinate (a) at (0,2.0);\n\\coordinate (lab) at (3,-1);\n\\draw (a) -- (0,0) -- (lab); \\node at (lab) {$B$};\n\\begin{scope}[shift={(1,1)}]\\coordinate (s) at (1,1);\\end{scope}\n\\end{tikzpicture}', setup)
    expect(Buffer.from(r.pdf, 'base64').subarray(0, 4).toString()).toBe('%PDF')
    expect(r.points.map((p) => p.name)).toEqual(['a', 'lab'])
    for (const p of r.points) for (const v of [p.left, p.top]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1) }
    expect(r.points[0]!.top).toBeLessThan(0.1)
    expect(r.points[1]!.left).toBeGreaterThan(0.85)
  }, 60_000)
})
