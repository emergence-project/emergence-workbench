// 선 아이콘(icons.tsx, 24×24)은 fill · stroke를 스스로 갖지 않고 놓인 자리의 CSS가 준다. 그 CSS가 빠지면 브라우저 기본값(검은 채움 · 선 없음)으로 뭉개진다 (12/28)

/** 채움이 기본값(검정)이고 선이 없는가. 채움을 스스로 정한 도형(점 · 별 등)은 뺀다 */
export const isBareIcon = ({ fill, stroke, ownFill }) => !ownFill && stroke === 'none' && fill === 'rgb(0, 0, 0)'

/** 보이는 24×24 아이콘 가운데 검게 채워진 것의 자리 (부모의 태그와 클래스, 겹치지 않게) */
export async function bareIcons(page) {
  const shapes = await page.evaluate(() => [...document.querySelectorAll('svg[viewBox="0 0 24 24"]')]
    .filter((svg) => svg.getClientRects().length > 0)
    .flatMap((svg) => [...svg.querySelectorAll('path, circle, rect, line, polyline, polygon, ellipse')].map((el) => {
      const css = getComputedStyle(el), own = el.closest('[fill]')
      const parent = svg.parentElement
      return {
        fill: css.fill, stroke: css.stroke, ownFill: !!own && svg.contains(own),
        at: parent ? [parent.tagName.toLowerCase(), ...parent.classList].join('.') : 'svg',
      }
    })))
  return [...new Set(shapes.filter(isBareIcon).map((s) => s.at))]
}
