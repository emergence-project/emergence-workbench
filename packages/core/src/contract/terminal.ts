/**
 * 터미널 API의 계약 (오른쪽 사이드바 › 터미널, 서버 routes/terminal.ts · 화면 api/terminal.ts).
 * 셸은 화면을 연 그 컴퓨터에서만 돈다: 이 컴퓨터의 주소(localhost · 127.0.0.1)로 연 화면만 쓸 수 있다.
 */
import { z } from 'zod'

/** GET /terminal: 이 화면에서 터미널을 쓸 수 있는지 */
export const TerminalStatus = z.object({
  available: z.boolean(),
  /** 쓸 수 없을 때 그 까닭 (원격 화면, 터미널 부품이 없음) */
  reason: z.string().optional(),
}).strict()
export type TerminalStatus = z.infer<typeof TerminalStatus>

/** 살아 있는 셸 하나: 화면을 떠나도 남고, 셸이 끝나거나(exit) 사용자가 끝내거나 앱 서버가 꺼지면 없어진다 */
export const TerminalShell = z.object({
  id: z.string(),
  /** 연 곳의 프로젝트 (모르고 열었으면 없음) */
  rid: z.string().optional(),
  /** 열 때의 폴더 */
  cwd: z.string(),
  /** 지금 앞에서 도는 프로그램의 이름 (쉬고 있으면 셸의 이름) */
  process: z.string(),
  /** 셸이 아닌 프로그램이 도는 중 */
  busy: z.boolean(),
  /** 연 때 (ISO) */
  started: z.string(),
  /** ssh로 들어간 다른 기기의 보일 이름 (없으면 이 컴퓨터의 셸) */
  device: z.string().optional(),
}).strict()
export type TerminalShell = z.infer<typeof TerminalShell>

/** GET /terminal/shells · DELETE /terminal/shells/:id: 이 컴퓨터에 열려 있는 셸, 연 차례로 */
export const TerminalShells = z.object({ shells: z.array(TerminalShell) }).strict()
export type TerminalShells = z.infer<typeof TerminalShells>

/** 웹소켓 /terminal/ws 화면 → 서버: 친 글자, 창 크기 */
export const TerminalInput = z.discriminatedUnion('t', [
  z.object({ t: z.literal('in'), d: z.string().max(64 * 1024) }).strict(),
  z.object({ t: z.literal('size'), cols: z.number().int().min(2).max(1000), rows: z.number().int().min(1).max(1000) }).strict(),
])
export type TerminalInput = z.infer<typeof TerminalInput>

/** 웹소켓 /terminal/ws 서버 → 화면: 셸 출력, 이은 셸(back은 살아 있던 셸이 그동안 낸 출력), 셸이 끝남 */
export const TerminalOutput = z.discriminatedUnion('t', [
  z.object({ t: z.literal('out'), d: z.string() }),
  z.object({ t: z.literal('start'), id: z.string(), rid: z.string().optional(), cwd: z.string(), shell: z.string(), device: z.string().optional(), back: z.string().optional() }),
  z.object({ t: z.literal('exit'), code: z.number() }),
  z.object({ t: z.literal('error'), message: z.string() }),
])
export type TerminalOutput = z.infer<typeof TerminalOutput>

/**
 * GET /agent-chats/:id/terminal-read: 그 대화의 프로젝트 폴더로 이 컴퓨터에서 연 터미널의 최근 출력 (12/14 피드백 19:34 2단계 안 A).
 * 에이전트(MCP terminal_read)가 묻지 않고 읽는다. 열쇠 · 토큰 · 이메일 꼴은 가려서 준다. 읽으면 그 대화에 「터미널 출력 n줄 읽음 · 가린 줄 m」 한 줄이 남는다
 */
export const TerminalRead = z.object({
  ok: z.boolean(),
  /** 읽은 줄 수 · 가린 줄 수 */
  lines: z.number().int(),
  masked: z.number().int(),
  text: z.string(),
  /** 못 읽은 까닭 (이 컴퓨터에 그 터미널이 없음, 설정에서 끔) */
  reason: z.string().optional(),
}).strict()
export type TerminalRead = z.infer<typeof TerminalRead>
