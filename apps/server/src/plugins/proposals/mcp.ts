// 에이전트 제안의 MCP 도구 (12/2 사용자 「관련 에이전트 도구도 제작해」). 도구는 앱 서버 API만 부른다.
// - feedback_report: 모든 대화(앱 안 · 중앙 · 앱 밖)에서. 한 대화 2건까지, 중앙은 하루 5건까지. 필수 칸이 빠지면 서버가 거절한다
// - feedback_report_results: feedback_report를 가진 대화가 지난 보고의 검수 결과를 읽는다 (12/2 피드백 「에이전트 제안」 #3)
// - feedback_reports · feedback_screen: 앱이 연 검수 대화에서만
// 설명은 ASD-STE100 원칙으로 쓴다: 짧은 평서문, 한 문장 한 사실, 정해진 용어
// 12/2 사용자 「에이전트 입장에서 필요한 기능이나 디자인 또는 개선점을 자유롭게 제시 … 에이전트를 통한 앱의 자기 개선」: 기능 제안도 받는다(분야 「도구 · 기능 필요」).
// 근거 없는 것을 거르는 일은 검수(기준 ④)만 한다
import { z } from 'zod'
import { EVIDENCE_KINDS, REPORT_KINDS, REPORT_LEVELS, REPORT_TYPES, REPORT_URGENCIES, Reports, SCREEN_VERDICTS } from '@rw/core/contract/proposals'
import { CENTRAL_REPORTS_PER_DAY, REPORTS_PER_CHAT, RAISE_MAX, resultsText } from '@rw/core/plugins/proposals'
import type { McpDeps } from '../index.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'

const text = (s: string) => ({ content: [{ type: 'text' as const, text: s }] })

/** 연결 안내 한 줄 (대화가 정해진 연결) */
export const PROPOSALS_INSTRUCTIONS = `Help the app improve itself: when something in the app gets in your way while you work (a bug, token waste, a work-environment problem, a design problem, or a tool or feature you needed and did not have) and you have evidence from your own work, send one feedback_report and continue your work. Read feedback_report_results first to see whether it was already reported and what the screening decided. Each conversation can send ${REPORTS_PER_CHAT} reports (the central conversation ${CENTRAL_REPORTS_PER_DAY} a day).`

export const REPORT_DESCRIPTION = [
  'Report one thing in the app that got in your way while you worked. The goal is that the app improves itself through its agents. The app keeps the report. A screening conversation checks it later. The user sees it only if the screening raises it.',
  'Send a report only when all of these are true:',
  '1. It is a bug, token waste, a work-environment problem, a design problem, or a tool or feature you needed (도구 · 기능 필요).',
  '2. You have evidence from your own work: steps that reproduce it, a measured value, a picture, or a tool record (for a missing tool: what you tried to do, what you used instead, and what happened, for example a blocked command).',
  '3. It is in the app, not in the task you do.',
  'A new feature, screen or setting is welcome when it comes from a real problem that you met. Give that problem as evidence. The screening drops a proposal without such evidence (criterion 4).',
  'Before you send it, read feedback_report_results: do not send a problem that is already there.',
  'Do not use this tool for feedback that the user asks you to leave. For that, use feedback_add: it opens a card in the conversation and the user files it.',
  'Design problems include: a color, font size, weight or radius that is not a variable in apps/web/src/tokens.css; a value that exists for light but not for dark (or the reverse); a part, symbol, button name or term that does not match .agents/design/design-system.md, or two that conflict (for example two symbols for one action); overlap or clipping. A line that scripts/ci/check-design.mjs reports is a tool record. A problem that the check does not find (for example text that overlaps in dark mode) is the most useful to report; give a picture from pnpm shots when you can.',
  'Type: 수정 when something is wrong and must be fixed, 제안 when it is an improvement that the user decides on (a new tool or feature is usually 제안), 질문 when you must ask what the user intends.',
  `Each conversation can send ${REPORTS_PER_CHAT} reports. The central conversation can send ${CENTRAL_REPORTS_PER_DAY} a day: it reports problems that repeat across sub-conversations, and the screening handles them. The app adds the conversation, the agent and the model. After you send it, continue your work. Do not wait for an answer.`,
  'Writing rules: Use short sentences. Put one fact in each sentence. Use the names that the app uses on the screen. Give each evidence item as one entry.',
].join('\n')

export function registerProposalTools(server: McpServer, deps: McpDeps): void {
  const conn = deps.conn
  if (!conn?.id) return
  // 검수 대화는 보고하지 않는다 (보고한 쪽이 아닌 쪽이 검수, 12/2 검토)
  if (!conn.screen) server.registerTool('feedback_report', {
    title: 'Report an app problem',
    description: REPORT_DESCRIPTION,
    inputSchema: {
      kind: z.enum(REPORT_KINDS).describe('Area (분야): 버그 (bug) · 토큰 낭비 (token waste) · 작업 환경 (work environment) · 디자인 (design) · 도구 · 기능 필요 (a tool or feature you needed)'),
      type: z.enum(REPORT_TYPES).describe('Type (유형), as in user feedback: 수정 (fix: something is wrong, fix it) · 제안 (suggestion: an improvement the user decides on) · 질문 (question: ask what the user intends)'),
      what: z.string().min(1).max(300).describe('What is wrong, in one sentence'),
      evidence: z.array(z.object({ kind: z.enum(EVIDENCE_KINDS).describe('재현 (steps) · 측정 (measured value) · 그림 (picture path) · 도구 기록 (tool record)'), text: z.string().min(1).max(600) })).min(1).max(8).describe('One entry for each item of evidence'),
      importance: z.enum(REPORT_LEVELS).describe('높음 (high) · 중간 (medium) · 낮음 (low)'),
      urgency: z.enum(REPORT_URGENCIES).describe('지금 (now) · 이번 주 (this week) · 언젠가 (some time)'),
      impact: z.string().max(600).optional().describe('Who or what the problem affects, and how much'),
      proposal: z.string().max(600).optional().describe('What to change, in one or two sentences'),
      files: z.array(z.string().max(300)).max(12).optional().describe('Related repository files'),
      target: z.string().max(200).optional().describe('Screen part, outermost first, joined by " › "'),
      pictures: z.array(z.string().max(200)).max(6).optional().describe('Only in an app conversation: names of pictures or mockups in mockups/ of the work folder (a screenshot from pnpm shots copied there, or a mockup with its .html). The app attaches them to the report'),
    },
    annotations: deps.writeOnce,
  }, async (a) => {
    const r = await deps.write('/api/proposals/reports', { ...a, chat: conn.id!, by: conn.agent() })
    if (!r.ok) return r.error
    const b = z.object({ id: z.string(), left: z.number(), per: z.enum(['chat', 'day']).optional() }).parse(r.body)
    // 사용자가 「올렸다」는 보고를 찾지 못했다 (12/14 피드백 14:36): 검수 전에도 「에이전트 제안 › 검수 대기」에 있다. 말할 때는 그 링크로
    return text(`Report ${b.id} is kept. Until the screening checks it, the user sees it under Feedback › Agent proposals › 검수 대기 (waiting); when you mention it, link it as [보고 ${b.id}](#/feedback/proposals/${b.id}) and say it waits for screening. feedback_report_results shows what the screening decided. You can send ${b.left} more ${b.per === 'day' ? 'today' : 'in this conversation'}. Continue your work.`)
  })
  // 보고한 쪽(과 다음 대화)이 검수 결과를 본다 (12/2 피드백 「에이전트 제안」 #3). 읽기만
  if (!conn.screen) server.registerTool('feedback_report_results', {
    title: 'Results of app problem reports',
    description: 'The app problem reports sent so far (feedback_report), newest first, and what happened to each: waiting, held, raised to the user, dropped or merged by the screening with its reasons and criterion, accepted or rejected by the user, and the user\'s notes. Read it before you send a report, so you do not send the same problem twice and you learn which reports were useful. mine: true shows only the reports of this conversation.',
    inputSchema: {
      mine: z.boolean().optional().describe('Only the reports of this conversation'),
      max: z.number().int().min(1).max(50).optional().describe('How many reports (default 20)'),
    },
    annotations: deps.ro,
  }, async ({ mine, max }) => {
    const r = await deps.read('/api/proposals/reports')
    if (!r.ok) return r.error
    const b = Reports.safeParse(r.body)
    if (!b.success) return text('The app server answered in a shape this entrance does not know (the entrance and the running app are different versions).')
    return text(resultsText(b.data.reports, { chat: conn.id!, ...(mine && { mine }), ...(max && { max }) }))
  })
  if (!conn.screen) return
  server.registerTool('feedback_reports', {
    title: 'Reports to screen',
    description: 'The reports that wait for screening, the screening criteria, the reports that the user restored or rejected, the user\'s notes, the other reports and the open feedback items. Read it before you call feedback_screen.',
    inputSchema: {},
    annotations: deps.ro,
  }, async () => {
    const r = await deps.read(`/api/proposals/queue?chat=${encodeURIComponent(conn.id!)}`)
    if (!r.ok) return r.error
    return text(z.object({ text: z.string() }).parse(r.body).text)
  })
  server.registerTool('feedback_screen', {
    title: 'Screen reports',
    description: [
      'Record your verdict on one or more reports. Give one item for each report.',
      `올림 (raise): the user sees it. At most ${RAISE_MAX} in this screening.`,
      '합침 (merge): the same problem is already reported. Give into: the report id or the feedback key. Do not merge into a feedback item that is already done: the app refuses it.',
      '거름 (drop): the report fails a criterion. Give criterion: the number (1-5).',
      '보류 (hold): you could not check the evidence. The next screening checks it again.',
      'reasons: one to five lines, one fact each. They show as a numbered list in the 검수 row of the report. Give type, importance and urgency only when you change them.',
      'If one item is wrong, the app records nothing. Then fix the item and call again.',
      'If the user says in this conversation that one of your verdicts is wrong, check it again and call feedback_screen for that report with the new verdict. This works only for verdicts of this conversation, only after the user wrote here, and not after the user accepted, rejected or restored the report.',
    ].join('\n'),
    inputSchema: {
      items: z.array(z.object({
        id: z.string().describe('Report id from feedback_reports'),
        verdict: z.enum(SCREEN_VERDICTS),
        reasons: z.array(z.string().min(1).max(300)).min(1).max(5).describe('Why, one fact per line'),
        type: z.enum(REPORT_TYPES).optional().describe('수정 · 제안 · 질문, only when you change it'),
        criterion: z.number().int().min(1).max(5).optional().describe('For 거름: the criterion number'),
        into: z.string().max(200).optional().describe('For 합침: the report id or feedback key'),
        importance: z.enum(REPORT_LEVELS).optional(),
        urgency: z.enum(REPORT_URGENCIES).optional(),
      })).min(1).max(30),
    },
    annotations: deps.writeOnce,
  }, async (a) => {
    const r = await deps.write('/api/proposals/screen', { chat: conn.id!, items: a.items })
    if (!r.ok) return r.error
    const b = z.object({ saved: z.number(), raised: z.number() }).parse(r.body)
    return text(`Recorded ${b.saved} verdicts (${b.raised} raised). The feedback screen shows them now.`)
  })
}
