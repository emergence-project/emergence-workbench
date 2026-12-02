// 에이전트 제안의 MCP 도구 (12/2 사용자 「관련 에이전트 도구도 제작해」). 도구는 앱 서버 API만 부른다.
// - feedback_report: 모든 대화(앱 안 · 중앙 · 앱 밖)에서. 한 대화 2건까지, 필수 칸이 빠지면 서버가 거절한다
// - feedback_reports · feedback_screen: 앱이 연 검수 대화에서만
// 설명은 ASD-STE100 원칙으로 쓴다: 짧은 평서문, 한 문장 한 사실, 정해진 용어
import { z } from 'zod'
import { EVIDENCE_KINDS, REPORT_KINDS, REPORT_LEVELS, REPORT_TYPES, REPORT_URGENCIES, SCREEN_VERDICTS } from '@rw/core/contract/proposals'
import { REPORTS_PER_CHAT, RAISE_MAX } from '@rw/core/plugins/proposals'
import type { McpDeps } from '../index.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'

const text = (s: string) => ({ content: [{ type: 'text' as const, text: s }] })

/** 연결 안내 한 줄 (모든 대화) */
export const PROPOSALS_INSTRUCTIONS = `App problems you meet while you work: when you see a bug, token waste, a work-environment problem or a design problem in the app and you have evidence, send one feedback_report and continue your work. Do not report new feature ideas. Each conversation can send ${REPORTS_PER_CHAT} reports.`

export const REPORT_DESCRIPTION = [
  'Report one problem in the app that you saw while you worked. The app keeps it. A screening conversation checks it later. The user sees it only if the screening raises it.',
  'Send a report only when all of these are true:',
  '1. The problem is a bug, token waste, a work-environment problem or a design problem.',
  '2. You have evidence: steps that reproduce it, a measured value, a picture, or a tool record.',
  '3. The problem is in the app, not in the task you do.',
  'Do not report a new feature, a new screen or a new setting. Do not report an idea without evidence.',
  'Do not use this tool for feedback that the user asks you to leave. For that, use feedback_add: it opens a card in the conversation and the user files it.',
  'Design problems include: a color, font size, weight or radius that is not a variable in apps/web/src/tokens.css; a value that exists for light but not for dark (or the reverse); a part, symbol, button name or term that does not match docs/design-system.md, or two that conflict (for example two symbols for one action); overlap or clipping. A line that scripts/ci/check-design.mjs reports is a tool record. A problem that the check does not find (for example text that overlaps in dark mode) is the most useful to report; give a picture from pnpm shots when you can.',
  'Type: 수정 when something is wrong and must be fixed, 제안 when it is an improvement that the user decides on, 질문 when you must ask what the user intends.',
  `Each conversation can send ${REPORTS_PER_CHAT} reports. After you send it, continue your work. Do not wait for an answer.`,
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
      kind: z.enum(REPORT_KINDS).describe('Area (분야): 버그 (bug) · 토큰 낭비 (token waste) · 작업 환경 (work environment) · 디자인 (design)'),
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
    const b = z.object({ id: z.string(), left: z.number() }).parse(r.body)
    return text(`Report ${b.id} is kept. The screening checks it later. You can send ${b.left} more in this conversation. Continue your work.`)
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
      '합침 (merge): the same problem is already reported. Give into: the report id or the feedback key.',
      '거름 (drop): the report fails a criterion. Give criterion: the number (1-5).',
      '보류 (hold): you could not check the evidence. The next screening checks it again.',
      'reasons: one to five lines, one fact each. They show as a numbered list in the 검수 row of the report. Give type, importance and urgency only when you change them.',
      'If one item is wrong, the app records nothing. Then fix the item and call again.',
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
