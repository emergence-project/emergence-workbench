// 설정 › LaTeX 「TeX」 절 · 서식 설정의 묻는 줄 · 계정 › TeX 줄 그림 (명세 84, 12/12 고친 시안): /api/tex · /api/tex/packages 답을 지어낸 상태로 바꾼다.
// 예제 컴퓨터(CI)의 TeX와 상관없이 같은 그림이 되게 한다. 이름은 12/12 Mac TinyTeX에서 본 것과 비슷하게 지었다
const PRB = { key: 'template:prb', files: ['revtex4-2.cls', 'braket.sty', 'physics.sty'], programs: [] }

/** @param {string} name 찍을 화면 이름 @param {string} lang 화면 말 (en이 아니면 한국어) */
export function texShot(name, lang) {
  const ko = lang !== 'en'
  const use = (key, label, files, programs, missing, packages) => ({ key, label, files, programs, missing, packages })
  const uses = [
    use('note', ko ? '노트 PDF' : 'Note PDF', ['multirow.sty', 'fancyhdr.sty', 'titlesec.sty'], ['latexmk', 'xelatex'], [], []),
    use('template:article', ko ? '기본 문서 (article)' : 'Basic document (article)', ['article.cls', 'amsmath.sty'], [], [], []),
    use(PRB.key, 'PRB (revtex4-2)', PRB.files, PRB.programs, ['revtex4-2.cls', 'physics.sty'], ['physics', 'revtex']),
    use('tikz', ko ? 'tikz 미리 보기' : 'TikZ preview', ['standalone.cls', 'tikz.sty'], ['latex', 'dvisvgm'], [], []),
  ]
  const base = { found: true, dist: 'tinytex', year: 2025, root: '/Users/me/Library/TinyTeX', install: 'app', uses, packages: ['physics', 'revtex'], job: null }
  if (name === 'latex-tex-none') return { ...base, found: false, dist: null, year: null, root: null, install: 'tinytex', uses: uses.map((u) => ({ ...u, missing: u.files, packages: [] })), packages: [] }
  // 그림 화면 (12/14 시안): 처음 깐 TinyTeX에 tikz 미리 보기의 standalone · dvisvgm이 없다
  if (name === 'figures-tex-ask' || name === 'figure-tex-ask') {
    const tikz = use('tikz', ko ? 'tikz 미리 보기' : 'TikZ preview', ['standalone.cls', 'tikz.sty'], ['latex', 'dvisvgm'], ['standalone.cls', 'dvisvgm'], ['dvisvgm', 'standalone'])
    return { ...base, uses: [...uses.filter((u) => u.key !== 'tikz'), tikz], packages: ['dvisvgm', 'physics', 'revtex', 'standalone'] }
  }
  if (name === 'latex-tex-admin') return { ...base, dist: 'mactex', root: '/usr/local/texlive/2025', install: 'admin' }
  if (name === 'latex-tex-installing') {
    return { ...base, job: { target: `use:${PRB.key}`, state: 'running', stage: 'install', done: 1, total: 2, packages: ['physics', 'revtex'], message: null, startedAt: new Date().toISOString(), endedAt: null,
      log: ['[1/2, 00:03/00:09] install: physics [34k]'] } }
  }
  return base
}

/** 설치된 패키지 목록 (설정 › LaTeX · 계정 › TeX 줄의 수). 쓰는 곳이 붙은 것과 아닌 것을 섞는다 */
export function texPackagesShot(lang) {
  const ko = lang !== 'en'
  const note = ko ? '노트 PDF' : 'Note PDF'
  const tikz = ko ? 'tikz 미리 보기' : 'TikZ preview'
  const used = { amsmath: ['PRB (revtex4-2)', ko ? '기본 문서 (article)' : 'Basic document (article)'], braket: ['PRB (revtex4-2)'], fancyhdr: [note], latexmk: [note], multirow: [note], pgf: [tikz], standalone: [tikz], titlesec: [note], dvisvgm: [tikz] }
  const names = ['amsfonts', 'amsmath', 'babel', 'booktabs', 'braket', 'caption', 'dvisvgm', 'etoolbox', 'fancyhdr', 'fontspec', 'geometry', 'graphics', 'hyperref', 'kotex-utf', 'l3kernel', 'latexmk', 'microtype', 'multirow', 'natbib', 'pgf', 'standalone', 'titlesec', 'tools', 'xcolor']
  return { available: true, packages: names.map((name) => ({ name, uses: used[name] ?? [] })) }
}
