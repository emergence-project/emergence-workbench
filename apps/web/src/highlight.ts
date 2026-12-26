/** 그 자리로 내려가 잠깐 칠한다 (피드백의 「그 자리로 가기」와 작업물 화면의 「공통 n개」가 함께 쓴다) */
export function highlight(el: Element) {
  el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  el.classList.remove('ui-jump')
  el.getBoundingClientRect() // 다시 그리게 해, 이어 눌러도 칠이 처음부터 다시 보이게
  el.classList.add('ui-jump')
  window.setTimeout(() => el.classList.remove('ui-jump'), 2400)
}
