// 주장 카드의 막힌 길과 쓴 정리 (명세 123 차례 4): 근거로 확인한 실패와 근거 없이 그만둔 것을 나눠 말한다
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { ClaimCard } from '../../TaskClaim'

it('막힌 길을 근거가 있는 것과 없는 것으로 나누고, 쓴 정리의 조건을 보인다', () => {
  const html = renderToStaticMarkup(<ClaimCard taskId="t" claim={{ id: 'C-01', statement: 'S', evidence: [], history: [], uses: [{ theorem: 'kk111', conditions: [{ condition: 'finite', why: 'dim 4' }] }], tried: [{ method: 'convexity', why: 'not convex', evidence: 'R1' }, { method: 'SDP', why: 'too slow' }] }}
    marks={undefined} marksFailed={false} runs={undefined} delivery={undefined} resultAt={undefined} agent="claude-code" closed={false} canJudge={false} onVerdict={async () => true} onRun={() => {}} onClaim={() => {}} onProcess={() => {}} />)
  expect(html).toMatch(/convexity[\s\S]*근거 R1[\s\S]*SDP[\s\S]*근거 없이 그만둠/)
  expect(html).toMatch(/kk111[\s\S]*finite: dim 4/)
})
