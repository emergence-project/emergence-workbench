// 설정 › LaTeX 「TeX」 절 · 계정 › TeX 줄 그림 (명세 84): /api/tex 답을 지어낸 상태로 바꾼다.
// 예제 컴퓨터(CI)의 TeX와 상관없이 같은 그림이 되게 한다. 누락 이름은 12/12 Mac TinyTeX에서 본 것과 비슷하게 지었다
/** @param {string} name 찍을 화면 이름 @param {string} lang 화면 말 (en이 아니면 한국어) */
export function texShot(name, lang) {
  const ko = lang !== 'en'
  const use = (key, label, files, programs, missing) => ({ key, label, files, programs, missing })
  const uses = [
    use('note', ko ? '노트 PDF' : 'Note PDF', ['multirow.sty', 'fancyhdr.sty', 'lastpage.sty', 'titlesec.sty', 'titling.sty', 'enumitem.sty', 'xurl.sty', 'bookmark.sty'], ['latexmk', 'xelatex'], ['multirow.sty', 'fancyhdr.sty', 'lastpage.sty', 'titlesec.sty', 'titling.sty', 'enumitem.sty', 'xurl.sty', 'bookmark.sty']),
    use('template:article', ko ? '기본 문서 (article)' : 'Basic document (article)', ['article.cls', 'amsmath.sty'], [], []),
    use('template:prl', 'PRL (revtex)', ['revtex4-1.cls', 'dcolumn.sty'], [], ['revtex4-1.cls']),
    use('template:prb', 'PRB (revtex4-2)', ['revtex4-2.cls', 'braket.sty'], [], []),
    use('tikz', ko ? 'tikz 미리 보기' : 'TikZ preview', ['standalone.cls', 'tikz.sty'], ['latex', 'dvisvgm'], ['standalone.cls', 'dvisvgm']),
  ]
  const packages = ['bookmark', 'dvisvgm', 'enumitem', 'fancyhdr', 'lastpage', 'multirow', 'revtex4-1', 'standalone', 'titlesec', 'titling', 'xurl']
  const base = { found: true, dist: 'tinytex', year: 2025, root: '/Users/me/Library/TinyTeX', install: 'app', uses, packages, command: null, job: null }
  if (name === 'latex-tex-admin') {
    const two = ['physics', 'revtex4-1']
    return { ...base, dist: 'mactex', root: '/usr/local/texlive/2025', install: 'admin', packages: two, command: `sudo tlmgr install ${two.join(' ')}`,
      uses: uses.map((u) => ({ ...u, missing: u.key === 'template:prl' ? ['revtex4-1.cls', 'physics.sty'] : [] })) }
  }
  if (name === 'latex-tex-installing') {
    return { ...base, job: { state: 'running', stage: 'install', done: 5, total: 11, packages, message: null, startedAt: new Date().toISOString(), endedAt: null,
      log: ['[4/11, 00:31/01:12] install: lastpage [4k]', '[5/11, 00:38/01:14] install: multirow [6k]'] } }
  }
  return base
}
