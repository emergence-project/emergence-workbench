// 에이전트가 검사를 시작하고 결과를 읽는 도구 (명세 123). 허락은 사용자만 하므로 도구로 두지 않는다
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { CheckStatus, VerificationList } from '@rw/core/contract/verification'
import type { McpDeps } from '../index.js'

const text = (s: string) => ({ content: [{ type: 'text' as const, text: s }] })

export const CHECK_INSTRUCTIONS = `Lean proofs of note blocks: write the Lean code in the project's Lean folder (lean: in workbench/verification.yaml), put @[claim "label"] on the declaration that states the block with that label, then call verification_check and read verification_result. Only that result makes the app show "proved"; saying so in a report does not. When a statement needs a hypothesis that is not proved yet, define it as a Prop with @[assumed] and take it as an argument. Do not change the check command or its tools unless the user asks: any change needs the user's approval again.`

/** 에이전트가 읽을 글 */
export function resultText(s: CheckStatus, blocks: VerificationList['blocks']): string {
  const lines = [
    s.config === 'missing' ? 'No check command yet. The user makes it in the app: Machine verification > Check settings.' : '',
    s.config === 'broken' ? `workbench/verification.yaml could not be used: ${s.error}` : '',
    s.command ? `Command: ${s.command.join(' ')} · Lean code: ${s.lean}` : '',
    s.config === 'ready' && s.approval !== 'ok' ? `Not approved${s.changed?.length ? ` (changed since: ${s.changed.join(', ')})` : ''}. Ask the user to approve it in the app: Machine verification > Check settings.` : '',
    s.library && s.library.state !== 'ready' ? `Lean library ${s.library.state === 'getting' ? 'is being downloaded' : 'not downloaded'}: ${s.library.packages.join(', ')}.${s.library.state === 'missing' ? ' Ask the user to download it in the app: Machine verification > Check settings.' : ''}` : '',
    s.blocked ? `Cannot run here: ${s.blocked}` : '',
    s.running ? `Running since ${s.running.at}.` : '',
    s.last?.error ? `The last run (${s.last.at}) failed, so the results below are from before it:\n${s.last.error}` : '',
    s.result && !s.result.trusted ? 'The result file was not written by this computer\'s app as it stands, so it counts for nothing here. Check again.' : '',
    s.result?.trusted ? `Result of ${s.result.at}${s.result.stale ? ' (stale: the Lean code changed after it)' : ''}: ${s.result.items} declarations` : '',
    ...(s.result?.trusted ? s.result.problems.map((p) => `Problem: ${p}`) : []),
    ...blocks.flatMap((b) => (b.lean ? [`- ${b.label} ${b.kind} "${b.title}": ${b.lean.stage}${b.lean.stale ? ' (stale)' : ''} · ${b.lean.name} · ${b.lean.file}${b.lean.line ? `:${b.lean.line}` : ''}${b.lean.assumes.length ? ` · assumes ${b.lean.assumes.join(', ')}` : ''}`] : [])),
  ]
  return lines.filter(Boolean).join('\n')
}

export function registerCheckTools(server: McpServer, { project, read, write, ro, writeOnce }: McpDeps): void {
  const url = (rid: string) => `/api/researches/${encodeURIComponent(rid)}/verification`
  const answer = async (rid: string, s: CheckStatus) => {
    const list = await read(url(rid))
    return list.ok ? text(resultText(s, VerificationList.parse(list.body).blocks)) : list.error
  }
  server.registerTool('verification_check', {
    title: 'Check the Lean code',
    description: "Run the project's approved check command on its Lean code. It takes from seconds to an hour and runs one at a time; read the outcome with verification_result. Refused until the user has approved the command, and again after the command or its tools change.",
    inputSchema: { project },
    annotations: writeOnce,
  }, async (a) => {
    const r = await write(`${url(a.project)}/check/run`, {})
    return r.ok ? answer(a.project, CheckStatus.parse(r.body)) : r.error
  })
  server.registerTool('verification_result', {
    title: 'Result of the Lean check',
    description: 'Whether the check command is approved or running, the last error, and the Lean stage of each labelled block: statement (no proof yet), conditional (rests on hypotheses not proved yet), proved, or definition.',
    inputSchema: { project },
    annotations: ro,
  }, async (a) => {
    const r = await read(`${url(a.project)}/check`)
    return r.ok ? answer(a.project, CheckStatus.parse(r.body)) : r.error
  })
}
