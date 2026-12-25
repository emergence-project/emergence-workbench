// 에이전트가 검사를 시작하고 결과를 읽는 도구 (명세 123). 허락은 사용자만 하므로 도구로 두지 않는다
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { blockKindName } from '@rw/core'
import { CheckStatus, MathlibFound, Material, VerificationAll, VerificationList } from '@rw/core/contract/verification'
import { findBlocks } from '@rw/core/plugins/verification'
import type { McpDeps } from '../index.js'

const text = (s: string) => ({ content: [{ type: 'text' as const, text: s }] })

export const CHECK_INSTRUCTIONS = `Before you verify a statement, call verification_find: it searches the blocks of every project, then Mathlib with source: mathlib. Try the names a mathematician would use and the Lean names. When a result matches, link it by its label instead of copying it, and check each of its conditions here. When nothing matches, write in the process section of the task what you searched for.
Lean proofs of note blocks: write the Lean code in the project's Lean folder (lean: in workbench/verification.yaml), put @[claim "label"] on the declaration that states the block with that label, then call verification_check and read verification_result. Only that result makes the app show "proved"; saying so in a report does not. When a statement needs a hypothesis that is not proved yet, define it as a Prop with @[assumed] and take it as an argument. Do not change the check command or its tools unless the user asks: any change needs the user's approval again.`

/** 에이전트가 읽을 글 */
export function resultText(s: CheckStatus, blocks: VerificationList['blocks']): string {
  const lines = [
    s.config === 'missing' ? 'No check command yet. The user makes it in the app: Machine verification > Check settings.' : '',
    s.config === 'broken' ? `workbench/verification.yaml could not be used: ${s.error}` : '',
    s.command ? `Command: ${s.command.join(' ')} · Lean code: ${s.lean}` : '',
    s.config === 'ready' && s.approval !== 'ok' ? `Not approved${s.changed?.length ? ` (changed since: ${s.changed.join(', ')})` : ''}. Ask the user to approve it in the app: Machine verification > Check settings.` : '',
    s.library && s.library.state !== 'ready' ? `Lean library ${s.library.state === 'getting' ? 'is being downloaded' : 'not downloaded'}: ${s.library.packages.join(', ')}.${s.library.state === 'missing' ? ' Ask the user to download it in the app: Machine verification > Check settings.' : ''}` : '',
    s.edit?.on ? `App conversations may edit, by absolute path with the file tools: workbench/verification.yaml, ${s.edit.dirs.map((d) => `${d}/`).join(', ')}` : 'App conversations may not edit the verification code: the user has not allowed it in Check settings.',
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

const SHOWN = 15, BODY = 700
/** 찾은 블록. 사용자가 승인하지 않은 것은 그렇다고 적어, 에이전트가 검증된 것으로 쓰지 않게 한다 */
export function foundText(all: VerificationAll, q: string): string {
  const hits = findBlocks(all.blocks, q, all.tagNames).sort((a, b) => Number(b.state === 'approved') - Number(a.state === 'approved') || b.uses - a.uses)
  const cut = (s: string) => (s.length > BODY ? `${s.slice(0, BODY)}…` : s)
  const lines = hits.slice(0, SHOWN).map((b) => [
    `- [${b.label ?? 'no label yet'}] ${blockKindName(b.kind)}${b.title ? ` (${b.title})` : ''} · project ${b.project} (${b.rid}) · ${b.note} (${b.doc})`,
    `  Status: ${b.state === 'approved' ? 'approved by the user' : `${b.state}, not checked by the user: do not rest on it`}${b.lean ? ` · Lean ${b.lean.name} (${b.lean.stage}${b.lean.stale ? ', stale' : ''}), ${b.lean.file}` : ''}`,
    ...(b.condition ? [`  Conditions: ${cut(b.condition)}`] : []),
    `  ${cut(b.body).replace(/\n/g, '\n  ')}`,
  ].join('\n'))
  return [
    hits.length ? `${hits.length} block(s) match "${q}"${hits.length > SHOWN ? `, first ${SHOWN} shown` : ''}. A block of another project cannot be embedded; name it as project and label in uses of your claim.` : `No block of any project matches "${q}". Try other words, then source: mathlib.`,
    ...lines, ...(all.failed.length ? [`Not searched (could not be read): ${all.failed.join(', ')}`] : []),
  ].join('\n')
}

export function registerCheckTools(server: McpServer, { project, read, write, ro, writeOnce, conn }: McpDeps): void {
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
  server.registerTool('verification_find', {
    title: 'Find verified statements',
    description: 'Search before verifying anything. source blocks (default): theorem and definition blocks of every project, by words in the text, conditions, tags, concept names (also Korean) and Lean names, with status and conditions. source mathlib: declarations of the Mathlib copy on this computer, by words in the name and statement (for example "trace mul comm"). All words must match.',
    inputSchema: { project, query: z.string().min(1).max(200), source: z.enum(['blocks', 'mathlib']).optional() },
    annotations: ro,
  }, async ({ project: rid, query, source }) => {
    if (source === 'mathlib') {
      const r = await read(`${url(rid)}/mathlib?q=${encodeURIComponent(query)}`)
      if (!r.ok) return r.error
      const { total, items, missing } = MathlibFound.parse(r.body)
      return text(missing ? 'This computer has no Mathlib copy for this project. The user gets it in the app: Machine verification > Check settings.' : [`${total} declaration(s) match "${query}"${total > items.length ? `, first ${items.length} shown` : ''}.`, ...items.map((x) => `- ${x.name} · ${x.file}:${x.line}\n  ${x.statement}`)].join('\n'))
    }
    const r = await read('/api/verification/all')
    return r.ok ? text(foundText(VerificationAll.parse(r.body), query)) : r.error
  })
  server.registerTool('verification_material', {
    title: 'Starting material of a block',
    description: 'For one labelled block: the definitions it uses, verified results that may help and the conditions they were verified under, related statements not verified yet, hypotheses not proved yet, and methods that already failed. Chosen by references and tags only, without proofs.',
    inputSchema: { project, label: z.string().describe('The five-character label of the block') },
    annotations: ro,
  }, async ({ project: rid, label }) => {
    const r = await read(`${url(rid)}/material?label=${encodeURIComponent(label)}`)
    return r.ok ? text(Material.parse(r.body).text || 'Nothing related was found by references or tags.') : r.error
  })
  server.registerTool('verification_meaning', {
    title: 'Report a meaning check',
    description: 'Only for the conversation that the app opened to check one block: whether what was verified (the Lean statement or the computation) means the same as the text of the block. statement = what was actually checked, as one self-contained mathematical statement in Markdown with LaTeX, written from the code. differences = one short question per point where the two differ, which the user can answer without reading Lean. Reporting again replaces the earlier report.',
    inputSchema: { project, label: z.string().describe('The five-character label of the block'), result: z.enum(['same', 'different']), statement: z.string(), differences: z.array(z.string()).optional() },
    annotations: writeOnce,
  }, async ({ project: rid, ...body }) => {
    if (!conn?.chat) return { ...text('Only a conversation that the app opened for a meaning check can report one.'), isError: true }
    const r = await write(`${url(rid)}/meaning`, { ...body, chat: conn.chat })
    return r.ok ? text(`Saved the meaning check of ${body.label}: ${body.result}. The user sees it in Machine verification.`) : r.error
  })
}
