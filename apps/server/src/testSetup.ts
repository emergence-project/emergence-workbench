// 모든 서버 테스트 파일 앞에 돈다 (vitest.config.ts setupFiles).
// 개인 저장소가 비공개인지 묻는 GitHub API(personalRepo.ts githubVisibility)는 테스트에서 바깥에 묻지 않는다:
// 이 컴퓨터의 gh 로그인을 읽지 않고, GitHub는 404(로그인 없이 보이지 않음 = 비공개)로 답하게 둔다. 다르게 답해야 하는 테스트는 그 파일에서 바꾼다
import os from 'node:os'
import path from 'node:path'
import { vi } from 'vitest'
import { useGithubFetch, useGithubToken } from './personalRepo.js'

// vi.waitFor의 기본 한도는 1초이고 vitest 설정으로 바꿀 수 없다. git을 여러 번 부르는 일은 CI가 바쁘면 1초를 넘겨,
// 상관없는 PR의 시험이 실패했다 (12/27). 기본만 10초로 늘린다: 되면 바로 끝나므로 통과하는 시험은 느려지지 않는다
// 한도를 넘으면 몇 번 확인했고 확인 사이가 가장 길게 얼마였는지 오류에 덧붙인다 (12/30). CI에서만 가끔 넘는 시험의 까닭을 가른다:
// 몇 번 확인하지 못했고 사이가 길면 실행기가 멈춘 것이고, 고르게 많이 확인했으면 기다리던 일이 정말 끝나지 않은 것이다
const waitFor = vi.waitFor
const clock = performance.now.bind(performance) // 가짜 시계를 쓰는 시험에서도 실제 시간
vi.waitFor = async (check, o) => {
  const from = clock()
  let last = from, gap = 0, n = 0
  const seen = () => { const t = clock(); gap = Math.max(gap, t - last); last = t }
  try {
    return await waitFor(() => { seen(); n++; return check() }, typeof o === 'number' ? o : { ...o, timeout: o?.timeout ?? 10_000 })
  } catch (e) {
    seen()
    if (e instanceof Error) e.message += `\n(vi.waitFor: ${Math.round(last - from)}ms 동안 ${n}번 확인, 확인 사이 최대 ${Math.round(gap)}ms)`
    throw e
  }
}

// 연구 대화의 Lean 꾸러미 폴더(agentCache.ts)는 홈의 캐시가 아니라 이 실행의 임시 폴더에 만든다
process.env.RW_AGENT_CACHE_DIR = path.join(os.tmpdir(), 'rw-agent-cache')

// 앱이 띄운 대화의 셸에는 그 계정 폴더가 CLAUDE_CONFIG_DIR로 있다. 테스트가 준 home보다 앞서 실제 계정 폴더를 읽으므로 지운다 (12/23).
// 이 변수가 필요한 테스트는 그 안에서 vi.stubEnv로 준다
delete process.env.CLAUDE_CONFIG_DIR

useGithubToken(async () => null)
useGithubFetch(async () => new Response('', { status: 404 }))
