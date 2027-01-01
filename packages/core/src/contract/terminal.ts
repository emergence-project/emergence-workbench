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
  // 「터미널에서 실행」으로 명령을 넣기 바로 전 (1/1 피드백 13:38): 그 명령이 끝나면 chat이 결과를 읽는다. chat이 없으면 앞서 넣은 것을 잊는다
  z.object({ t: z.literal('run'), chat: z.string().max(200).optional(), rid: z.string().max(200).optional() }).strict(),
])
export type TerminalInput = z.infer<typeof TerminalInput>

/** 웹소켓 /terminal/ws 서버 → 화면: 셸 출력, 이은 셸(back은 살아 있던 셸이 그동안 낸 출력), 셸이 끝남 */
export const TerminalOutput = z.discriminatedUnion('t', [
  z.object({ t: z.literal('out'), d: z.string() }),
  z.object({ t: z.literal('start'), id: z.string(), rid: z.string().optional(), cwd: z.string(), shell: z.string(), device: z.string().optional(), back: z.string().optional() }),
  z.object({ t: z.literal('exit'), code: z.number() }),
  z.object({ t: z.literal('error'), message: z.string() }),
  // 넣은 명령의 결과: 끝나면 대화에 보냄(wait) · 보냄(sent) · 보내지 못함(failed, why) · 보내지 않음(none: 설정에서 끔, 명령을 지움)
  z.object({ t: z.literal('run'), state: z.enum(['wait', 'sent', 'failed', 'none']), why: z.string().optional() }),
])
export type TerminalOutput = z.infer<typeof TerminalOutput>

/**
 * GET /agent-chats/:id/terminal-read: 그 대화의 프로젝트에서 사용자가 마지막에 쓴 터미널의 최근 출력 (12/14 피드백 19:34 2단계 안 A).
 * 이 컴퓨터가 서버면 이어진 다른 컴퓨터에서 연 터미널도 본다 (12/31 피드백 22:11).
 * 에이전트(MCP terminal_read)가 묻지 않고 읽는다. 열쇠 · 토큰 · 이메일 꼴은 가려서 준다. 읽으면 그 대화에 「터미널 출력 n줄 읽음 · 가린 줄 m」 한 줄이 남는다
 */
export const TerminalRead = z.object({
  ok: z.boolean(),
  /** 읽은 줄 수 · 가린 줄 수 */
  lines: z.number().int(),
  masked: z.number().int(),
  text: z.string(),
  /** 다른 컴퓨터에서 연 터미널이면 그 컴퓨터의 이름 */
  from: z.string().optional(),
  /** 못 읽은 까닭 (그 터미널이 없음, 설정에서 끔) */
  reason: z.string().optional(),
}).strict()
export type TerminalRead = z.infer<typeof TerminalRead>

/** 한 번에 읽는 줄 수와 다른 컴퓨터가 보내는 한 줄의 글자 수 */
export const TERMINAL_LINES_MAX = 500
export const TERMINAL_LINE_MAX = 2000

/** 실시간 알림 연결로 서버 → 이어진 다른 컴퓨터의 앱 서버: 이 프로젝트의 터미널 출력을 달라 (에이전트가 읽을 때만 묻는다) */
export const TerminalAsk = z.object({ type: z.literal('terminal-ask'), ask: z.string().max(100), rid: z.string().max(200), lines: z.number().int().min(1).max(TERMINAL_LINES_MAX) })
export type TerminalAsk = z.infer<typeof TerminalAsk>

/** POST /devices/terminal: 그 답. 가리는 것은 터미널이 있는 컴퓨터가 보내기 전에 한다 */
export const TerminalShare = z.object({
  ask: z.string().max(100),
  machine: z.string().max(200),
  /** 가린 줄들. 그 프로젝트의 터미널이 없거나 끔이면 없다 */
  lines: z.array(z.string().max(TERMINAL_LINE_MAX)).max(TERMINAL_LINES_MAX).optional(),
  masked: z.number().int().min(0).default(0),
  /** 사용자가 그 터미널을 마지막에 쓴 뒤 지난 시간 (ms). 컴퓨터마다 시계가 달라 시각을 보내지 않는다 */
  idle: z.number().min(0).default(0),
  /** 그 컴퓨터의 설정에서 이 환경의 터미널 읽기를 껐다 */
  off: z.boolean().optional(),
  /** 그 터미널이 ssh로 들어간 기기의 이름 */
  device: z.string().max(200).optional(),
})
export type TerminalShare = z.infer<typeof TerminalShare>

/** 대화가 저절로 받는 결과의 줄 수. 더 필요하면 에이전트가 terminal_read로 읽는다 */
export const TERMINAL_DONE_LINES = 80
/** POST /agent-chats/:id/terminal-done: 다른 컴퓨터의 터미널에서 그 대화의 명령이 끝났다 (기기 열쇠로만). 줄은 그 컴퓨터가 가려서 보낸다 */
export const TerminalDone = z.object({
  /** 터미널이 있는 곳의 이름. 대화가 도는 컴퓨터의 터미널이면 없다 */
  from: z.string().max(400).optional(),
  /** 끝의 줄들과, 잘라 내기 전의 줄 수 */
  lines: z.array(z.string().max(TERMINAL_LINE_MAX)).max(TERMINAL_DONE_LINES),
  total: z.number().int().min(0),
  masked: z.number().int().min(0),
}).strict()
export type TerminalDone = z.infer<typeof TerminalDone>
export const TerminalShared = z.object({ ok: z.literal(true) }).strict()
export type TerminalShared = z.infer<typeof TerminalShared>
