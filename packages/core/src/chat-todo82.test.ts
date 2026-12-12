// 할 일 82: 「외부」가 값을 모르는 변수 때문인지 가리는 두 선택 (unreadWhy vars · commandKind varLift)
import { describe, expect, it } from 'vitest'
import { commandKind, varOnlyOutside } from './chat-auto.js'
import { unreadWhy } from './chat-known.js'

const kind = (c: string, varLift?: boolean) => commandKind(c, { cwd: '/w/p', home: '/h', inside: () => true, ...(varLift === false && { varLift }) })

describe('할 일 82: unreadWhy 의 vars: false', () => {
  it('값을 모르는 변수만 못 읽은 줄은 까닭이 없다', () => {
    for (const c of ['git log $(cat r)', 'git log "$x"', 'find . $x', 'git -C $(cat r) status', 'cat > "$f" < a']) {
      expect(unreadWhy(c)?.why, c).toBe('var')
      expect(unreadWhy(c, { vars: false }), c).toBeUndefined()
    }
  })
  it('변수 뒤의 다른 까닭은 그대로 찾는다', () => {
    expect(unreadWhy('git log $(cat r); eval x', { vars: false })).toEqual({ why: 'syntax', name: 'eval' })
    expect(unreadWhy('git -C $(cat r) -c a=b log', { vars: false })?.why).toBe('syntax')
    expect(unreadWhy('git --exec-path=/x log $(cat r)', { vars: false })?.why).toBe('syntax')
    expect(unreadWhy('git log $(mystery)', { vars: false })).toEqual({ why: 'prog', name: 'mystery' })
  })
})

describe('할 일 82: commandKind 의 varLift: false', () => {
  it('값을 모르는 변수로 「외부」에 올리지 않는다', () => {
    for (const c of ['git log $(cat r)', 'git -C $(cat r) status', 'git log "$x"']) {
      expect(kind(c), c).toBe('outside')
      expect(kind(c, false), c).not.toBe('outside')
    }
  })
  it('다른 까닭으로 외부인 줄은 그대로 외부다', () => {
    for (const c of ['curl https://example.com', 'git push "$x"', 'git -C $(cat r) push']) expect(kind(c, false), c).toBe('outside')
  })
  it('varOnlyOutside 는 변수 때문에만 외부인 줄을 가린다', () => {
    const o = { cwd: '/r', home: '/h', inside: () => true }
    for (const c of ['git log $(cat r)', 'git --exec-path=/x log $(cat r)']) expect(varOnlyOutside(c, o), c).toBe(true)
    for (const c of ['curl https://example.com', 'git -C $(cat r) push', 'git log']) expect(varOnlyOutside(c, o), c).toBe(false)
  })
})
