// 이 컴퓨터의 에이전트 표 (12/30 검토): 대화가 어디서 도는지 아직 모르는 동안에도 이 컴퓨터의 목록만 보인다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AcpAgents } from './AcpAgents'
import { qk } from './queries'

const custom = (name: string) => ({ id: `x-${name}`, name, installed: true, custom: true, command: name.toLowerCase() })
const place = (remote: boolean) => ({ server: { machine: 'mini', label: 'Mac mini', this: !remote }, remote, live: true, checked: true, open: false })
function draw(o: { place?: ReturnType<typeof place>; here?: string[] }) {
  const q = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  if (o.place) q.setQueryData(qk.chatPlace, o.place)
  // here를 붙이지 않고 물은 답: 서버를 쓰는 맥에서는 서버의 목록이다
  q.setQueryData(qk.agentKinds, [custom('ServerOnly')])
  if (o.here) q.setQueryData(qk.agentKindsHere, o.here.map(custom))
  return renderToStaticMarkup(<QueryClientProvider client={q}><AcpAgents at="here" name="이 컴퓨터" nameEn="this computer" onSaved={() => {}} /></QueryClientProvider>)
}

describe('이 컴퓨터의 설정은 처음부터 이 컴퓨터의 목록을 본다', () => {
  it('기기 정보를 읽는 동안 서버의 에이전트와 삭제 단추가 나오지 않는다', () => {
    const h = draw({})
    expect(h).not.toContain('ServerOnly')
    expect(h).not.toContain('에이전트 삭제')
    expect(h).toContain('읽는 중…')
  })
  it('기기 정보보다 이 컴퓨터의 목록이 먼저 오면 그것을 보인다', () => {
    const h = draw({ here: ['HereOnly'] })
    expect(h).toContain('HereOnly')
    expect(h).not.toContain('ServerOnly')
  })
  it('서버를 쓰는 맥에서도 이 컴퓨터의 목록이다', () => {
    const h = draw({ place: place(true), here: ['HereOnly'] })
    expect(h).toContain('HereOnly')
    expect(h).not.toContain('ServerOnly')
  })
  it('서버를 쓰지 않으면 한 목록을 함께 쓴다', () => expect(draw({ place: place(false) })).toContain('ServerOnly'))
})
