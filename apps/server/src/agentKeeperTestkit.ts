// 백그라운드 실행기 시험(명세 162)이 함께 쓰는 가짜 모델 서버: 진짜 Claude Code가 여기에 묻는다
import http from 'node:http'

type Block = { type: string; text?: string; name?: string; input?: object; id?: string }
/** 지시의 글로 부를 도구를 정하고, 결과가 오면 그 글을 담아 답하는 가짜 모델 */
const CALLS: Record<string, Block | Block[]> = {
  SLOW: { type: 'tool_use', name: 'Bash', input: { command: 'sleep 3; echo x >> ran.txt; echo slow-done', description: 'x' } },
  CARD: { type: 'tool_use', name: 'Bash', input: { command: 'echo x >> card.txt; echo card-done', description: 'x' } },
  // 한 답에서 명령 둘을 함께 부른다: Claude Code는 앞의 것이 끝난 뒤에야 뒤의 것의 허락을 묻는다
  PAIR: [
    { type: 'tool_use', name: 'Bash', input: { command: 'sleep 3; echo x >> ran.txt; echo first-done', description: 'x' } },
    { type: 'tool_use', name: 'Bash', input: { command: 'echo x >> second.txt; echo second-done', description: 'x' } },
  ],
  PLAN: { type: 'tool_use', name: 'ExitPlanMode', input: {} },
  FIND: { type: 'tool_use', name: 'ToolSearch', input: { query: 'select:mcp__workbench__confirm_ask', max_results: 5 } },
  APPTOOL: { type: 'tool_use', name: 'mcp__app__merge', input: {} },
  CALC: { type: 'tool_use', name: 'Bash', input: { command: 'sleep 6; echo x >> calc.txt; echo calc-done', description: 'x', run_in_background: true } },
}
export function fakeModel(): http.Server {
  let n = 0
  return http.createServer((q, r) => {
    let b = ''
    q.on('data', (d) => { b += d }).on('end', () => {
      if (!q.url?.includes('/messages') || q.url.includes('count')) { r.setHeader('content-type', 'application/json'); r.end('{"input_tokens":10}'); return }
      const j: { model: string; tools?: { name: string }[]; messages: { content: string | (Block & { content?: unknown })[] }[] } = JSON.parse(b)
      const parts = j.messages.flatMap((m) => (typeof m.content === 'string' ? [] : m.content))
      const results = parts.filter((c) => c.type === 'tool_result'), all = JSON.stringify(j.messages)
      const call = j.tools?.some((t) => t.name === 'Bash') && !results.length ? Object.entries(CALLS).find(([k]) => all.includes(k))?.[1] : undefined
      const blocks: Block[] = call ? [call].flat().map((x) => ({ ...x, id: `toolu_${++n}` })) : [{ type: 'text', text: `SAW ${JSON.stringify(results.at(-1)?.content ?? '')}${all.includes('<status>completed') ? ' NOTIFIED' : ''}` }]
      // THINK: 도구의 결과를 받고 답하기까지 1초 걸린다. SDK가 중단할 때 기다리는 2초보다 짧아야, 바로 끝내지 않으면 옛 차례가 답한다
      setTimeout(() => {
      r.writeHead(200, { 'content-type': 'text/event-stream' })
      const s = (type: string, d: object) => r.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`)
      s('message_start', { message: { id: `msg_${++n}`, type: 'message', role: 'assistant', model: j.model, content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 1 } } })
      for (const [index, block] of blocks.entries()) {
      s('content_block_start', { index, content_block: block.type === 'text' ? { type: 'text', text: '' } : { ...block, input: {} } })
      s('content_block_delta', { index, delta: block.type === 'text' ? { type: 'text_delta', text: block.text } : { type: 'input_json_delta', partial_json: JSON.stringify(block.input) } })
      s('content_block_stop', { index })
      }
      s('message_delta', { delta: { stop_reason: call ? 'tool_use' : 'end_turn' }, usage: { output_tokens: 5 } })
      s('message_stop', {})
      r.end()
      }, results.length && all.includes('THINK') ? 1000 : 0)
    })
  })
}
