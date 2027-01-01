/** 공부 주제의 초안과 목차 조율 (명세 181 PR 2): 끝난 예제 대화가 안을 낸 것처럼 정하는 중인 목록의 응답만 바꾼다 */
export async function showStudyAsk(page, name, chat, en) {
  const at = new Date().toISOString(), adjust = name.endsWith('study-adjust')
  const title = adjust ? 'Graph Theory' : en ? 'Spectral Graph Theory' : '스펙트럼 그래프 이론'
  const part = (group, titles) => titles.map((x) => ({ title: x, group }))
  const draft = adjust
    ? { chapters: [{ was: 1 }, { was: 2 }, { was: 3 }, { title: en ? 'Extremal graph theory' : '극단 그래프 이론', goals: [en ? 'State and prove Turán’s theorem' : '투란 정리를 말하고 증명한다'] }, { was: 4 }, { was: 5 }] }
    : {
        summary: en ? 'Read the eigenvalue bounds needed for the coloring project' : '채색 연구에 쓸 고윳값 부등식까지 읽는다',
        about: { goal: [en ? 'Prove the Hoffman bound without notes' : '호프만 부등식을 보지 않고 증명한다'], scope: [en ? 'Finite simple graphs' : '유한 단순 그래프'], out: [en ? 'Random graphs' : '확률 그래프'], level: [en ? 'Knows linear algebra' : '선형대수는 안다'] },
        chapters: en
          ? [...part('Basics', ['Adjacency matrix', 'Laplacian', 'Interlacing']), ...part('Bounds', ['Hoffman bound', 'Wilf bound', 'Expander mixing lemma'])]
          : [...part('기초', ['인접 행렬', '라플라시안', '고윳값의 끼임']), ...part('부등식', ['호프만 부등식', '윌프 부등식', '확장 그래프의 섞임 정리'])],
      }
  const talk = { chat, rid: '_library', ...(adjust && { book: 'graph-theory' }), title, busy: false, asks: true, card: { kind: 'study', at, id: `shot-${name}`, title, ...(adjust && { book: 'graph-theory' }), draft, why: '' } }
  await page.goto('about:blank') // 앞 화면이 받아 둔 목록을 쓰지 않게 새로 연다
  await page.route((url) => url.pathname === '/api/library/study-talks', (route) => route.fulfill({ json: { talks: [talk] } }))
}
