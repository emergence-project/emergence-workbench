// 앱 비밀번호 창의 차례 (12/27 피드백): 겹쳐 연 창도 저마다 끝을 듣고, 처리 중인 일은 취소로 전해지지 않는다
import { describe, expect, it } from 'vitest'
import { passwordDialogs, type Shown } from './passwordDialogs'

function setup() {
  let s: Shown<string, string> = {}
  const d = passwordDialogs<string, string>((n) => { s = n })
  const heard: string[] = []
  const hear = (name: string, p: Promise<boolean>) => { void p.then((ok) => heard.push(`${name}:${ok}`)) }
  return { d, heard, hear, seen: () => [s.ask?.what, s.mode?.what], entry: () => s.ask, settle: () => new Promise((r) => setTimeout(r)) }
}

describe('앱 비밀번호 창의 차례', () => {
  it('창이 떠 있을 때 온 창은 기다렸다가, 앞 창이 끝나면 새 창으로 뜬다', async () => {
    const { d, heard, hear, seen, entry, settle } = setup()
    hear('제거', d.ask('제거'))
    hear('로그인', d.ask('로그인'))
    expect(seen()).toEqual(['제거', undefined])
    const first = entry()?.id
    d.cancel('ask')
    expect(seen()).toEqual(['로그인', undefined])
    // 다른 창이라 넣던 비밀번호를 물려받지 않는다 (React key)
    expect(entry()?.id).not.toBe(first)
    d.end('ask', true)
    await settle()
    expect(heard).toEqual(['제거:false', '로그인:true'])
    expect(seen()).toEqual([undefined, undefined])
  })

  it('처리 중에는 취소 · 화면 바뀜으로 끝나지 않고, 된 일은 됐다고 전한다', async () => {
    const { d, heard, hear, seen, entry, settle } = setup()
    hear('제거', d.ask('제거'))
    d.busy('ask', true)
    d.cancel('ask')
    d.leave()
    await settle()
    expect(heard).toEqual([])
    expect(seen()).toEqual(['제거', undefined])
    d.end('ask', true)
    await settle()
    expect(heard).toEqual(['제거:true'])
    // 실패해 다시 넣을 수 있게 된 창은 취소된다
    hear('로그인', d.ask('로그인'))
    d.busy('ask', true)
    d.busy('ask', false)
    expect(entry()?.busy).toBe(false)
    d.cancel('ask')
    await settle()
    expect(heard).toEqual(['제거:true', '로그인:false'])
  })

  it('정하는 창은 묻는 창 위에 바로 뜨고, 그동안 온 묻는 창은 둘 다 끝난 뒤에 뜬다', async () => {
    const { d, heard, hear, seen, settle } = setup()
    hear('제거', d.ask('제거'))
    hear('잊음', d.mode('잊음'))
    hear('바꾸기', d.mode('바꾸기'))
    hear('로그인', d.ask('로그인'))
    expect(seen()).toEqual(['제거', '잊음'])
    d.end('ask', false)
    expect(seen()).toEqual([undefined, '잊음'])
    d.end('mode', true)
    expect(seen()).toEqual([undefined, '바꾸기'])
    d.cancel('mode')
    expect(seen()).toEqual(['로그인', undefined])
    await settle()
    expect(heard).toEqual(['제거:false', '잊음:true', '바꾸기:false'])
  })

  it('화면이 바뀌면 기다리던 창까지 취소로 끝난다', async () => {
    const { d, heard, hear, seen, settle } = setup()
    hear('제거', d.ask('제거'))
    hear('로그인', d.ask('로그인'))
    d.leave()
    await settle()
    expect(heard.sort()).toEqual(['로그인:false', '제거:false'])
    expect(seen()).toEqual([undefined, undefined])
  })
})
