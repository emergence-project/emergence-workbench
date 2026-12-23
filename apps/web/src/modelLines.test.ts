// 모델 메뉴를 짧게 (12/23 피드백): 갈래마다 최신 하나, Codex의 새 id 꼴, 최신을 따르는 별칭
import { describe, expect, it } from 'vitest'
import { familyOf, modelFamilies } from './AgentPick'
import { knownModel, latestModels } from './modelLines'

const m = (value: string, name: string, resolved?: string) => ({ value, name, desc: '', ...(resolved && { resolved }) })
const names = (l: { name: string }[]) => l.map((x) => x.name)

describe('갈래마다 최신 하나', () => {
  it('Claude: 최신 넷과 이전 버전', () => {
    const { latest, older } = latestModels(modelFamilies([m('opus', 'Opus 5.6'), m('sonnet', 'Sonnet 5.6'), m('fable', 'Fable 5.2'), m('haiku', 'Haiku 5.5'), m('claude-opus-5-5', 'Opus 5.5'), m('claude-haiku-4-5', 'Haiku 4.5'), m('claude-opus-5', 'Opus 5')]))
    expect(names(latest)).toEqual(['Opus 5.6', 'Sonnet 5.6', 'Fable 5.2', 'Haiku 5.5'])
    expect(names(older)).toEqual(['Opus 5.5', 'Haiku 4.5', 'Opus 5'])
  })
  it('버전은 수로 견준다 (5.10은 5.9보다 새것). 차례가 뒤여도 최신을 고른다', () => {
    expect(names(latestModels(modelFamilies([m('a', 'Opus 5.9'), m('b', 'Opus 5.10')])).latest)).toEqual(['Opus 5.10'])
  })
  it('버전 없는 이름은 저마다 한 갈래다', () => {
    expect(latestModels(modelFamilies([m('a', 'GPT A'), m('b', 'GPT B')])).older).toEqual([])
  })
})

describe('Codex id', () => {
  const list = ['6.3 Astra', '6.2 Astra', '6.2 Sol'].flatMap((n) => ['low', 'medium'].map((d) => m(`gpt-${n.toLowerCase().replace(' ', '-')}[${d}]`, `GPT-${n} (${d})`)))
  it('gpt-…[깊이]를 모델과 노력으로 나눈다', () => {
    const { latest, older } = latestModels(modelFamilies(list))
    expect(names(latest)).toEqual(['GPT-6.3 Astra', 'GPT-6.2 Sol'])
    expect(names(older)).toEqual(['GPT-6.2 Astra'])
    expect(latest[0]!.base).toBe('gpt-6.3-astra')
    // 대화에는 받은 id를 그대로 적는다
    expect(latest[0]!.variants).toEqual([{ suffix: 'low', value: 'gpt-6.3-astra[low]' }, { suffix: 'medium', value: 'gpt-6.3-astra[medium]' }])
    expect(familyOf('default', [m('default', '기본', 'gpt-6.3-astra[medium]'), ...list])).toMatchObject({ suffix: 'medium', real: { base: 'gpt-6.3-astra' } })
  })
  it('깊이가 아닌 대괄호는 나누지 않는다', () => {
    expect(modelFamilies([m('opus[1m]', 'Opus')])[0]).toMatchObject({ base: 'opus[1m]', variants: [] })
  })
})

it('전에 고른 버전 id는 그 버전이 최신인 동안 별칭 줄로 보이고, 새 버전이 나오면 이전 버전으로 남는다', () => {
  expect(knownModel('claude-fable-5-2', [m('fable', 'Fable 5.2', 'claude-fable-5-2')])).toBe('fable')
  expect(knownModel('claude-fable-5-2', [m('fable', 'Fable 5.3', 'claude-fable-5-3'), m('claude-fable-5-2', 'Fable 5.2', 'claude-fable-5-2')])).toBe('claude-fable-5-2')
})
