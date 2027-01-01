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

/** 공부 주제에서 고른 글의 「받을 대화」 (2027-01-01 피드백): 예제 대화 하나를 옆에 열고, 지식 · 프로젝트 · 중앙의 대화가 있는 것처럼 목록의 응답만 바꾼다 */
export async function showStudyChats(page, base, chat, rid, en) {
  const ago = (hours) => new Date(Date.now() - hours * 3600_000).toISOString()
  const name = (ko, english) => (en ? english : ko)
  await page.goto(base)
  await page.evaluate((id) => localStorage.setItem('rw-agent-panel-_library', JSON.stringify(id)), chat)
  await showStudyAsk(page, 'study-adjust', 'shot-tune', en)
  await page.route(/\/api\/agent-chats(\?|$)/, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const res = await route.fetch(), body = await res.json(), one = body.chats.find((c) => c.id === chat)
    if (!one) return route.fulfill({ response: res, json: body })
    const row = (id, at, title, hours) => ({ ...one, id, rid: at, title, updated: ago(hours), main: undefined })
    return route.fulfill({ response: res, json: { ...body, chats: [
      row('shot-project', rid, name('채색 연구의 표 정리', 'Tables of the coloring project'), 1),
      row('shot-central', '_central', name('중앙', 'Central'), 2),
      row('shot-papers', '_library', name('논문의 빠진 칸 채우기', 'Fill in missing paper fields'), 3),
      row('shot-older', '_library', name('개념노트 정리', 'Tidy the concept notes'), 30),
      row('shot-tune', '_library', name('목차 조율 · 그래프 이론', 'Outline · Graph Theory'), 50),
      row(chat, '_library', name('색칠 정리 묻기', 'Ask about the coloring theorem'), 70),
    ] } })
  })
}
/** 주제 설명을 고르고 「대화에 첨부」의 받을 대화를 펼친다. 목록이 관련도 순서가 아니면 던진다 */
export async function pickStudyText(page) {
  const text = page.locator('.st-sum').first()
  await text.waitFor({ timeout: 10_000 })
  await text.evaluate((el) => { getSelection()?.selectAllChildren(el); el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })) })
  await page.locator('[data-ui="대화에 첨부"]').click({ timeout: 10_000 })
  await page.locator('[data-ui="고른 글 첨부 칸"] [data-ui="받을 대화"]').click({ timeout: 10_000 })
  const rows = page.locator('.pick-chats .pick-chat-t')
  await rows.first().waitFor({ timeout: 10_000 })
  const names = await rows.allInnerTexts()
  const want = [/색칠 정리|coloring theorem/, /목차 조율|Outline/, /빠진 칸|missing paper/, /개념노트|concept notes/, /중앙|Central/, /표 정리|Tables/, /새 대화|New conversation/]
  if (names.length !== want.length || want.some((w, i) => !w.test(names[i]))) throw new Error(names.join(' / '))
}
