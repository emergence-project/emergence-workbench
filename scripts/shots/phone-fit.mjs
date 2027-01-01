// 폰 화면을 찍은 뒤 다른 크기에서도 재 본다 (12/29). 그림은 390 폭 하나뿐이라, 작은 폰과 가로로 돌린 폰의 깨짐이 보이지 않았다.
//   넘침: 화면 전체와, 옆으로 밀어 볼 수 없는데 화면 밖에 있는 단추 · 입력란
//   입력란의 글자: 아이폰은 16px보다 작으면 누를 때 화면을 확대한다
const BASE = { width: 390, height: 844 }
// 360 · 412는 안드로이드에 흔한 폭이다 (2027-01-02)
const SIZES = [BASE, { width: 320, height: 568 }, { width: 360, height: 780 }, { width: 412, height: 915 }, { width: 844, height: 390 }]

/** 지금 크기에서 찾은 문제들. W = 정한 화면 폭: 쪽이 넘치면 폰의 innerWidth도 함께 늘어나, 그것과 견주면 넘침을 놓친다 */
const measure = (page, width, tabs) => page.evaluate(({ W, tabs }) => {
  const found = new Set()
  if (document.documentElement.scrollWidth > W) found.add('화면이 옆으로 넘친다')
  if (tabs && !document.querySelector('.ph-tabs')?.getBoundingClientRect().height) found.add('아래 탭이 없다')
  const slides = (el) => { for (let a = el.parentElement; a; a = a.parentElement) if (/auto|scroll/.test(getComputedStyle(a).overflowX) && a.scrollWidth > a.clientWidth) return true; return false }
  for (const el of document.querySelectorAll('button, a[href], input, select, textarea')) {
    const r = el.getBoundingClientRect(), name = el.getAttribute('data-ui') || el.getAttribute('aria-label') || el.className || el.tagName
    if (!r.width || !r.height || !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue
    if ((r.left < -1 || r.right > W + 1) && !slides(el)) found.add(`화면 밖: ${name}`)
    if (el.matches('input:not([type="checkbox"], [type="radio"], [type="range"], [type="color"], [type="file"]), textarea:not(.xterm-helper-textarea), select') && parseFloat(getComputedStyle(el).fontSize) < 16) found.add(`입력란의 글자가 16px보다 작다: ${name}`)
  }
  return [...found]
}, { W: width, tabs })

/** 크기마다 재고 처음 크기로 되돌린다. tabs = 아래 탭이 있어야 하는 화면인가 */
export async function phoneFit(page, { tabs = true } = {}) {
  const problems = []
  // 단추를 누르러 내려간 화면은 아래 탭이 숨어 있다 (2027-01-02, phone/tabsAway.ts): 맨 위로 올리면 돌아와야 한다
  if (tabs && !await page.locator('.ph-tabs').count()) {
    await page.evaluate(() => { for (const el of document.querySelectorAll('*')) if (el.scrollTop > 0 && el.clientHeight >= innerHeight / 2) el.scrollTop = 0 })
    await page.locator('.ph-tabs').waitFor({ timeout: 2000 }).catch(() => undefined) // 돌아오지 않으면 아래에서 「아래 탭이 없다」로 잡는다
  }
  for (const size of SIZES) {
    if (size !== BASE) { await page.setViewportSize(size); await page.waitForTimeout(80) }
    for (const x of await measure(page, size.width, tabs)) problems.push(`${size.width}×${size.height} ${x}`)
  }
  await page.setViewportSize(BASE)
  await page.waitForTimeout(80)
  return problems
}
