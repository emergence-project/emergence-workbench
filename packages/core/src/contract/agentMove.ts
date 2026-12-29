/**
 * 에이전트가 옮긴 노트 (12/28 사용자 결정 「에이전트가 파일관리 권한이 있는게 편할 것 같아」): MCP note_move가 화면의 「옮기기…」와 같은 코드로 옮긴다.
 * 카드로 묻지 않고, 옮긴 뒤 그 대화에 한 줄(MovedLine)을 남긴다. 되돌리기는 화면의 사용자만 한다.
 * 서버 apps/server/src/routes/agentMoves.ts · agentMoveLine.ts, 화면 apps/web/src/AgentMoved.tsx.
 */
import { z } from 'zod'
import { DocMoveBreak, DocMoveTo } from './docs.js'

const Note = z.object({ rid: z.string(), doc: z.string(), title: z.string() }).strict()
/** 노트가 있던 · 있는 자리. place = 그때의 이름 (프로젝트 › 주제, 지식 라이브러리 › 분류) */
const Place = z.object({ rid: z.string(), doc: z.string(), place: z.string() }).strict()

/** POST /api/agent-moves. breaks = 끊기는 링크가 있어도 옮긴다 (사용자가 알고 그러라고 했을 때). chat = 부른 앱 안 대화: 그 대화의 권한으로 옮기고, 거기에 되돌릴 줄을 남긴다 */
export const AgentMoveBody = z.object({
  rid: z.string().min(1), doc: z.string().min(1), to: DocMoveTo, chat: z.string().min(1),
  breaks: z.boolean().optional(), agent: z.string().optional(),
}).strict()
export const AgentMoved = z.object({
  title: z.string(), from: Place, to: Place,
  links: z.array(Note), pictures: z.number(), records: z.number(),
  breaks: z.array(Note.extend({ why: DocMoveBreak }).strict()),
  /** 읽지 못해 링크를 확인하지 못한 프로젝트의 이름 */
  unread: z.array(z.string()),
}).strict()

/**
 * POST /api/agent-renames (MCP note_rename): 프로젝트 노트의 제목을 화면과 같은 코드로 바꾼다. 개념노트의 제목은 concept_edit가 바꾼다.
 * breaks = 잠긴 노트의 링크가 끊겨도 바꾼다 (사용자가 알고 그러라고 했을 때)
 */
export const AgentRenameBody = z.object({
  rid: z.string().min(1), doc: z.string().min(1), title: z.string().trim().min(1).max(120), chat: z.string().min(1), breaks: z.boolean().optional(),
}).strict()
export const AgentRenamed = z.object({ rid: z.string(), doc: z.string(), title: z.string(), was: z.string(), links: z.array(Note), breaks: z.array(Note) }).strict()

/** 대화의 한 줄. was = 제목을 바꾼 줄의 옛 제목 (자리는 그대로다). answer = 사용자가 되돌림, told = 그 사실을 에이전트에게 전함. undo는 앱을 다시 켜면 쓸 수 없다 (서버 fileChanges.ts) */
export const MovedLine = z.object({
  kind: z.literal('moved'), at: z.string(), id: z.string(), title: z.string(), was: z.string().optional(), from: Place, to: Place,
  links: z.array(Note), breaks: z.array(Note.extend({ why: DocMoveBreak }).strict()), undo: z.string(),
  answer: z.literal('undone').optional(), answeredAt: z.string().optional(), told: z.literal(true).optional(),
  /** 되돌릴 기록이 없어졌다 (앱을 다시 켰거나 오래됨). 화면에 건넬 때만 붙고 저장하지 않는다 (서버 agentAskFull.ts wireItem) */
  stale: z.literal(true).optional(),
}).strict()
export const MovedUndoBody = z.object({ line: z.string().min(1) }).strict()

export type AgentMoveBody = z.input<typeof AgentMoveBody>
export type AgentMoved = z.infer<typeof AgentMoved>
export type AgentRenameBody = z.input<typeof AgentRenameBody>
export type AgentRenamed = z.infer<typeof AgentRenamed>
export type MovedLine = z.infer<typeof MovedLine>
export type MovedUndoBody = z.infer<typeof MovedUndoBody>
