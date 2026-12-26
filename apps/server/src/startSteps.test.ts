import { expect, it } from 'vitest'
import { startSteps } from './startSteps.js'

it('켤 때의 단계마다 걸린 시간을 한 줄로 적는다', () => {
  const at = [120, 1620.4, 1700]
  const steps = startSteps(() => at.shift()!)
  steps.done('코드 읽기'); steps.done('개인 저장소'); steps.done('화면 열기')
  expect(steps.line()).toBe('켜는 데 1700ms: 코드 읽기 120 · 개인 저장소 1500 · 화면 열기 80')
})
