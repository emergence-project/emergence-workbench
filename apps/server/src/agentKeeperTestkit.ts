// 지킴이 시험(명세 162)이 함께 쓰는 가짜 모델 서버: 진짜 Claude Code가 여기에 묻는다
import http from 'node:http'

type Block = { type: string; text?: string; name?: string; input?: object; id?: string }
/** 지시의 글로 부를 도구를 정하고, 결과가 오면 그 글을 담아 답하는 가짜 모델 */
const CALLS: Record<string, Block> = {
  SLOW: { type: 'tool_use', name: 'Bash', input: { command: 'sleep 3; echo x >> ran.txt; echo slow-done', description: 'x' } },
  CARD: { type: 'tool_use', name: 'Bash', input: { command: 'echo x >> card.txt; echo card-done', description: 'x' } },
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
      const block: Block = call ? { ...call, id: `toolu_${++n}` } : { type: 'text', text: `SAW ${JSON.stringify(results.at(-1)?.content ?? '')}${all.includes('<status>completed') ? ' NOTIFIED' : ''}` }
      // THINK: 도구의 결과를 받고 답하기까지 잠시 걸린다
      setTimeout(() => {
      r.writeHead(200, { 'content-type': 'text/event-stream' })
      const s = (type: string, d: object) => r.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`)
      s('message_start', { message: { id: `msg_${++n}`, type: 'message', role: 'assistant', model: j.model, content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 1 } } })
      s('content_block_start', { index: 0, content_block: block.type === 'text' ? { type: 'text', text: '' } : { ...block, input: {} } })
      s('content_block_delta', { index: 0, delta: block.type === 'text' ? { type: 'text_delta', text: block.text } : { type: 'input_json_delta', partial_json: JSON.stringify(block.input) } })
      s('content_block_stop', { index: 0 })
      s('message_delta', { delta: { stop_reason: call ? 'tool_use' : 'end_turn' }, usage: { output_tokens: 5 } })
      s('message_stop', {})
      r.end()
      }, results.length && all.includes('THINK') ? 2000 : 0)
    })
  })
}
