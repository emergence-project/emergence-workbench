// TeX가 컴파일에 쓰는 클래스 · 패키지 파일 읽기와 tlmgr 꾸러미 이름 (명세 84).
// 서버의 설정 › LaTeX 「TeX」 절(apps/server/src/texTools.ts)과 테스트의 컴파일 건너뛰기(apps/server/src/testkit.ts)가 함께 쓴다.
import { buildSettingTex, type LatexTemplate } from './latex-setup.js'

/**
 * LaTeX 글이 부르는 클래스(.cls) · 패키지(.sty) 파일 이름.
 * - 주석 줄(% · // · /** · *)은 뺀다: 예로 든 \usepackage{name}을 세지 않는다.
 * - \ifPDFTeX … \else 갈래는 pdfTeX일 때만 쓴다. 앱은 XeTeX로 컴파일하므로 뺀다 (lmodern).
 * - rw-로 시작하는 것은 앱이 빌드 폴더에 넣어 주는 자기 스타일이라 TeX에 없어도 된다.
 */
export function texFilesUsed(text: string): string[] {
  const body = text.replace(/\\ifPDFTeX[\s\S]*?\\else/g, '').split('\n').filter((l) => !/^\s*(\/\*\*|\*|\/\/|%)/.test(l)).join('\n')
  const need = new Set<string>()
  for (const m of body.matchAll(/\\+documentclass(?:\[[^\]]*\])?\{([\w-]+)\}/g)) need.add(`${m[1]}.cls`)
  for (const m of body.matchAll(/\\+(?:usepackage|RequirePackage)(?:\[[^\]]*\])?\{([^}]+)\}/g)) {
    for (const raw of m[1]!.split(',')) {
      const p = raw.trim()
      if (/^[\w-]+$/.test(p) && !p.startsWith('rw-')) need.add(`${p}.sty`)
    }
  }
  return [...need].sort()
}

/** 서식 하나를 컴파일할 때 쓰는 LaTeX 글: 문서 클래스 · 머리 · setting.tex (스타일 파일 files:의 글은 부르는 쪽이 더한다) */
export function templateTex(t: LatexTemplate): string {
  return [t.documentClass, t.preamble, buildSettingTex(t)].join('\n')
}

/**
 * 파일 → TeX Live(tlmgr) 꾸러미 이름. 파일 이름과 꾸러미 이름이 다른 것만 적는다.
 * 앱의 서식 · 연구노트 스타일 · tikz 미리 보기가 쓰는 것을 모았다. 여기 없으면 .sty · .cls를 뗀 이름으로 설치하고, 그런 꾸러미가 없으면 서버가 `tlmgr search --global --file`로 찾는다.
 */
export const TEX_FILE_PACKAGES: Readonly<Record<string, string>> = {
  'amssymb.sty': 'amsfonts',
  'amsthm.sty': 'amscls',
  'bm.sty': 'tools',
  'dcolumn.sty': 'tools',
  'tabularx.sty': 'tools',
  'array.sty': 'tools',
  'longtable.sty': 'tools',
  'calc.sty': 'tools',
  'graphicx.sty': 'graphics',
  'tikz.sty': 'pgf',
  'dsfont.sty': 'doublestroke',
  'mathrsfs.sty': 'jknapltx',
  'kotex.sty': 'kotex-utf',
  'nicefrac.sty': 'units',
  'subcaption.sty': 'caption',
  'fontenc.sty': 'latex',
  'revtex4-2.cls': 'revtex',
  'article.cls': 'latex',
}

/** 프로그램 → 꾸러미 이름 (PATH에서 찾는 것) */
export const TEX_PROGRAM_PACKAGES: Readonly<Record<string, string>> = {
  latexmk: 'latexmk',
  xelatex: 'xetex',
  latex: 'latex-bin',
  dvisvgm: 'dvisvgm',
}

/** 파일 · 프로그램의 꾸러미 이름. 표에 없으면 .sty · .cls를 뗀 이름 (대개 같다) */
export function texPackageOf(name: string): string {
  return TEX_FILE_PACKAGES[name] ?? TEX_PROGRAM_PACKAGES[name] ?? name.replace(/\.(sty|cls)$/, '')
}

