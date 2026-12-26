import fs from 'node:fs'
import path from 'node:path'
import { hashOf, isOutside, isInside } from './fsutil.js'
import { escapeLatexText, markdownToLatex } from '@rw/core'
import { FIGURES_META, LIBRARY_SCOPE, TIKZ_LIBS, figureFile, listFigureSources, resolveFigure, type FigureKind } from './figures.js'
import type { Registry } from './registry.js'
import { realAt } from './envFolderParts.js'
import { t } from './i18n.js'
import { svgToPdf } from './svgPdf.js'

export interface FigureEmbeds {
  figure: (name: string) => string | undefined
  /** ![캡션](대상)의 대상이 라이브러리 그림이면 그 그림 (figure 환경 안에 들어가 가운데 맞춤 없이) */
  image: (target: string, width: string) => string | undefined
  files: { name: string; abs: string; data: Buffer; kind: FigureKind }[]
  preamble: string
  /** PDF로 바꾸지 못해 이름 상자로 둔 svg (명세 73) */
  svg: string[]
  excluded: string[]
  /** 프로젝트와 라이브러리 밖의 파일이라 이름 상자로 둔 그림 */
  outside: string[]
  inputs: string[]
}

export type FigureEmbedResolver = (text: string, dirs: string[], allowParent?: boolean, graphicsExtensions?: boolean) => FigureEmbeds

/** 그림은 프로젝트(와 라이브러리) 안의 파일만 쓴다. 링크는 따라가서 본다 (TeX가 읽는 폴더를 정하는 texBox.ts와 같은 기준) */
export const figureInside = (abs: string, roots: string[]): boolean => { const real = realAt(abs); return roots.some((r) => isInside(realAt(r), real)) }

/** 기존 Markdown 첨부 파일을 먼저 쓴다. 컴파일 때는 graphicx가 찾는 확장자도 살핀다. */
function localFile(name: string, dirs: string[], roots: string[], allowParent: boolean, graphicsExtensions: boolean): string | undefined {
  const rel = path.normalize(name)
  if (path.isAbsolute(rel) || (!allowParent && isOutside(rel))) return undefined
  const variants = [rel, ...(graphicsExtensions && !path.extname(rel) ? ['.pdf', '.png', '.jpg', '.jpeg'].map((ext) => `${rel}${ext}`) : [])]
  for (const dir of dirs) for (const file of variants) {
    const abs = path.resolve(dir, file)
    try { if (fs.statSync(abs).isFile() && figureInside(abs, roots)) return abs } catch { /* 다음 기존 경로를 살핀다. */ }
  }
  return undefined
}

/** 확장자가 이것이면 그 파일만, 아니면 graphicx가 붙여 볼 확장자까지 본다 */
const GRAPHIC = /\.(?:pdf|png|jpe?g|eps|bmp|svg)$/i
const TRIED = ['', '.pdf', '.png', '.jpg', '.jpeg', '.eps', '.bmp', '.PDF', '.PNG', '.JPG', '.JPEG', '.EPS', '.BMP']
/** 있는 파일이지만 프로젝트와 라이브러리 밖인 그림. TeX가 직접 읽지 않게 이름 상자로 둔다. 없는 파일은 거짓 */
function refusedFile(name: string, dirs: string[], roots: string[]): boolean {
  return dirs.some((dir) => (GRAPHIC.test(name) ? [''] : TRIED).some((ext) => {
    const abs = path.resolve(dir, name + ext)
    try { return fs.statSync(abs).isFile() && !figureInside(abs, roots) } catch { return false }
  }))
}

/** svg를 바꾼 PDF를 두는 빌드 · 내보내기 폴더. 원본 자리(figure-library/)와 나눠 같은 이름의 pdf 원본과 겹치지 않게 한다 */
export const SVG_PDF_DIR = 'figure-library-svg'

const centered = (body: string) => `\\begin{center}\n${body}\n\\end{center}`
const placeholder = (name: string) => `\\fbox{\\texttt{${escapeLatexText(name)}}}`

/** 그림 하나를 그리는 LaTeX: 폭을 받아 그린다 (tikz는 원본 크기). 못 그리는 것은 이름 상자이고 가운데 맞추지 않는다. */
type Draw = ((width: string) => string) & { box?: true }
const box = (name: string): Draw => Object.assign(() => placeholder(name), { box: true as const })

/** 원본은 읽기만 하고, 생성 본문에서 쓸 경로·원본 바이트를 함께 돌려준다. */
export function figureEmbedResolver(registry: Registry, rid?: string): FigureEmbedResolver {
  return (text, dirs, allowParent = false, graphicsExtensions = false) => {
    const roots = [...(rid ? [registry.get(rid).repo] : []), ...(registry.libraryPath ? [registry.libraryPath] : [])]
    // 변환기가 실제로 그리는 그림만 모은다 (코드·수식·숨긴 메모는 제외).
    // ![[이름]]은 라이브러리 그림, ![캡션](대상)은 노트 폴더에 없을 때만 라이브러리 그림.
    const names = new Set<string>(), targets = new Set<string>()
    markdownToLatex(text, {
      figure: (name) => { names.add(name); return undefined },
      image: (target) => { targets.add(target); return undefined },
    })
    const draws = new Map<string, Draw>()
    const files = new Map<string, FigureEmbeds['files'][number]>()
    const svg = new Set<string>(), excluded = new Set<string>(), outside = new Set<string>(), inputs = new Set<string>()
    let tikz = false
    const figures = names.size || targets.size ? listFigureSources(registry, [LIBRARY_SCOPE, ...(rid ? [rid] : [])]) : []
    const library = (name: string): Draw | undefined => {
      const fig = resolveFigure(figures, name, rid)
      if (!fig) return undefined
      try {
        const { abs, folder, file, kind } = figureFile(registry, fig.id)
        const root = fs.realpathSync(folder.dir)
        const real = fs.realpathSync(abs)
        if (!isInside(root, real) || !fs.statSync(real).isFile()) return undefined
        // 그림 폴더가 통째로 밖을 가리키는 링크
        if (!figureInside(real, [folder.repo])) { outside.add(name); return box(name) }
        const data = fs.readFileSync(real)
        const output = `figure-library/${fig.scope}/${file}`
        inputs.add(abs)
        const meta = path.join(folder.dir, FIGURES_META)
        if (fs.existsSync(meta) && isInside(root, fs.realpathSync(meta))) inputs.add(meta)
        files.set(output, { name: output, abs, data, kind })
        if (kind === 'tikz') {
          const source = data.toString('utf8')
          if (/\\documentclass/.test(source)) {
            excluded.add(output)
            files.delete(output)
            return box(name)
          }
          tikz = true
          const input = `\\input{${output}}`
          const body = /\\begin\{tikzpicture\}/.test(source) ? input : `\\begin{tikzpicture}\n${input}\n\\end{tikzpicture}`
          return () => body
        }
        if (kind === 'svg') {
          // LaTeX는 SVG를 넣지 못한다: PDF로 바꿔 넣고, 원본 svg는 zip 내보내기에만 담는다 (명세 73)
          const pdf = `${SVG_PDF_DIR}/${fig.scope}/${file.slice(0, -path.extname(file).length)}.pdf`
          try { files.set(pdf, { name: pdf, abs, data: svgToPdf(data), kind: 'pdf' }) } catch { svg.add(output); return box(name) }
          return (width) => `\\includegraphics[width=${width}]{${pdf}}`
        }
        return (width) => `\\includegraphics[width=${width}]{${output}}`
      } catch { return undefined /* 없거나 읽지 못하는 원본은 기존 변환으로 둔다. */ }
    }
    /** 노트 폴더의 svg도 라이브러리 그림처럼 PDF로 바꿔 넣는다. 이름은 내용의 해시다: 여러 노트를 묶어 내보낼 때 이름이 같은 다른 svg가 겹치지 않게 */
    const localSvg = (name: string, abs: string): Draw | undefined => {
      if (path.extname(abs).toLowerCase() !== '.svg') return undefined
      inputs.add(abs)
      try {
        const data = fs.readFileSync(abs)
        const pdf = `${SVG_PDF_DIR}/note/${hashOf(data.toString('utf8'))}.pdf`
        files.set(pdf, { name: pdf, abs, data: svgToPdf(data), kind: 'pdf' })
        return (width) => `\\includegraphics[width=${width}]{${pdf}}`
      } catch { svg.add(name); return box(name) }
    }
    /** 밖의 그림: 같은 이름의 라이브러리 그림이 없으면 이름 상자 */
    const refused = (name: string): Draw => library(name) ?? (outside.add(name), box(name))
    const snippets = new Map<string, string>()
    for (const name of names) {
      const out = refusedFile(name, dirs, roots)
      const local = out ? undefined : localFile(name, dirs, roots, allowParent, graphicsExtensions)
      const drawn = local && localSvg(name, local)
      if (drawn) { snippets.set(name, drawn.box ? drawn('') : centered(drawn('0.8\\linewidth'))); continue }
      if (local) {
        // 빌드에 복사한 그림(지난 컴파일의 것도)이 같은 경로의 로컬 파일을 가리지 않게 한다.
        if (graphicsExtensions && path.normalize(name).startsWith('figure-library' + path.sep)) {
          snippets.set(name, `\\includegraphics[width=0.8\\linewidth]{${local}}`)
        }
        continue
      }
      const draw = out ? refused(name) : library(name)
      if (draw) snippets.set(name, draw.box ? draw('') : centered(draw('0.8\\linewidth')))
    }
    for (const target of targets) {
      // 노트 폴더의 파일이 먼저다 (같은 이름의 라이브러리 그림이 있어도).
      const out = refusedFile(target, dirs, roots)
      const local = out ? undefined : localFile(target, dirs, roots, allowParent, graphicsExtensions)
      const draw = out ? refused(target) : local ? localSvg(target, local) : library(target)
      if (draw) draws.set(target, draw)
    }
    return {
      figure: (name) => snippets.get(name),
      image: (target, width) => draws.get(target)?.(width),
      files: [...files.values()],
      preamble: tikz ? `\\usepackage{tikz}\n\\usetikzlibrary{${TIKZ_LIBS}}` : '',
      svg: [...svg], excluded: [...excluded], outside: [...outside], inputs: [...inputs],
    }
  }
}

/** 컴파일에 쓰이는 원본만 빌드 폴더에 쓴다. SVG는 zip 내보내기에서만 담는다. */
export function writeFigureEmbeds(embeds: FigureEmbeds, dir: string): void {
  const root = path.resolve(dir)
  const rejectSymlink = (file: string) => {
    try {
      if (fs.lstatSync(file).isSymbolicLink()) throw new Error(t('빌드 폴더의 그림 경로에 심볼릭 링크가 있어 쓰지 않았습니다', 'Not written: a figure path in the build folder contains a symbolic link'))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }
  for (const file of embeds.files) {
    if (file.kind === 'svg') continue
    const dest = path.resolve(root, file.name)
    if (!isInside(root, dest)) throw new Error(t('그림 원본은 빌드 폴더 안에만 쓸 수 있습니다', 'Figure sources can only be written inside the build folder'))
    fs.mkdirSync(root, { recursive: true })
    let folder = root
    // 기존 빌드 파일의 링크를 따라 원본 폴더나 다른 위치에 쓰지 않는다.
    for (const part of path.relative(root, path.dirname(dest)).split(path.sep).filter(Boolean)) {
      folder = path.join(folder, part)
      rejectSymlink(folder)
      fs.mkdirSync(folder, { recursive: true })
    }
    rejectSymlink(dest)
    fs.writeFileSync(dest, file.data)
  }
}
