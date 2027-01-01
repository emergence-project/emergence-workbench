/**
 * 공부 화면에서 옆으로 넘친 칸의 이름 (study-topic.mjs · study-quiz.mjs).
 * 말줄임 칸 안의 글은 화면에서 잘려 보이므로 넘친 것이 아니다. 말줄임 칸 자신이 밖으로 나가면 넘친 것이다.
 * 칸 이름을 적어 빼지 않는다: 오른쪽 에이전트 칸의 대화 줄처럼 늦게 뜨는 것이 그때그때 걸린다 (1/2)
 * @param {import('playwright-core').Page} page
 */
export const spilled = (page) => page.evaluate(() => {
  const main = document.querySelector('[data-ui="공부"]:is(main)')
  if (!main) return ['no study screen']
  const right = main.getBoundingClientRect().right
  /** @param {Element} el */
  const cut = (el) => {
    for (let a = el.parentElement; a && a !== main; a = a.parentElement) {
      const s = getComputedStyle(a)
      if (s.textOverflow === 'ellipsis' && s.overflowX !== 'visible') return true
    }
    return false
  }
  return [document.documentElement, ...main.querySelectorAll('*')].filter((el) => {
    if (el === document.documentElement) return el.scrollWidth > window.innerWidth
    const box = el.getBoundingClientRect()
    // 옆으로 미는 수식도 넘친 것이 아니다
    return box.width > 0 && box.right > right + 1 && !el.closest('.katex-display') && !cut(el)
  }).map((el) => el.getAttribute('class') || el.tagName).slice(0, 5)
})
