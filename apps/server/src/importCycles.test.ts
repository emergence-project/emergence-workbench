import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { cycles, moduleGraph } from '@rw/core/testing/importCycles'

// 서버 모듈이 서로 물려 불러오는 묶음이 늘거나 커지지 않는지 본다 (12/23: 화면에만 이 시험이 있어, 서버에는 12/22 · 12/23에도 묶음이 생기고 커졌다).
// 물린 모듈은 불러오는 차례에 따라 맨 위에서 쓰는 상수가 아직 없을 수 있다. 지금은 서로의 것을 함수 안에서만 써서 깨지지 않는다.
// 계산은 core의 testing/importCycles.ts에 있다 (타입만 가져오는 import는 세지 않고, 늦게 불러오는 import('…')는 센다).

const ROOT = path.dirname(fileURLToPath(import.meta.url))

/**
 * 지금 남은 묶음 (12/23에 잰 것). 새 묶음을 여기에 더하지 않는다: 둘이 함께 쓰는 조각을 잎 파일로 옮겨 양쪽이 그 파일을 부르게 한다.
 * 묶음을 풀거나 줄였으면 이 목록에서도 지우거나 줄인다 (시험이 알린다). 다 풀면 화면처럼 빈 목록이 된다.
 */
const KNOWN: string[][] = [
  // 에이전트 대화 · MCP 도구 · 플러그인: agentPolicy.ts(고위험 영역)를 지난다
  ['agentChatsBase.ts', 'agentPolicy.ts', 'agentPrompts.ts', 'mcp.ts', 'mcpChats.ts', 'mcpInstructions.ts', 'mcpOutputs.ts', 'mcpTasks.ts', 'mcpToolKinds.ts', 'plugins/index.ts', 'plugins/verification/handOver.ts', 'plugins/verification/index.ts', 'plugins/verification/promote.ts', 'taskOpinions.ts', 'taskStart.ts'],
  ['agentEdits.ts', 'agentSuggest.ts'],
  // 노트 목록이 원고 정보를 읽고, 원고 컴파일이 노트의 블록 · 그림을 읽는다: manuscript.ts를 「원고 정보」와 「컴파일」로 나누면 풀린다
  ['docs.ts', 'figureEmbeds.ts', 'figures.ts', 'manuscript.ts', 'noteBlocks.ts', 'noteList.ts', 'noteTrash.ts'],
  ['feedback.ts', 'feedbackMockups.ts'],
  // 작업물의 사용처가 작업의 실행 기록을 읽고, 실행 기록이 작업물 파일을 읽는다: outputs.ts의 outputsRoot · OUTPUT_YAML · parseOutput을 잎 파일로 옮기면 풀린다
  ['outputUses.ts', 'outputs.ts', 'taskRuns.ts'],
  // 작업 파일 읽기 · 쓰기(taskPath · readTask · parseTask · saveTask …)를 tasks.ts에서 잎 파일로 옮기면 풀린다
  ['taskNew2.ts', 'taskReport2.ts', 'tasks.ts'],
]

const byFirst = (a: string[], b: string[]) => a[0]!.localeCompare(b[0]!)

describe('서버 모듈의 불러오기', () => {
  it('서로 물린 묶음이 적어 둔 것뿐이다 (늘어도, 커져도, 줄었는데 목록이 그대로여도 실패)', () => {
    const graph = moduleGraph(ROOT)
    expect(graph.size).toBeGreaterThan(300) // 파일을 못 찾아 그냥 통과하지 않게
    expect(graph.get('comments.ts')).toContain('commentsRead.ts') // `./x.js`로 적은 불러오기를 x.ts로 찾았다
    expect(cycles(graph).sort(byFirst)).toEqual([...KNOWN].sort(byFirst))
  }, 30_000) // 서버 파일을 모두 읽는다: 컴퓨터가 바쁘면 5초를 넘는다
})
