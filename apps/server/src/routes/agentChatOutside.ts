// 앱 밖에서 이어 보기 (11/30 「이 대화」 기본정보의 바깥 단추 안 A): 작업 폴더를 Finder에서, 그 세션을 맥 터미널에서 claude --resume으로.
// 둘 다 이 컴퓨터의 화면에서 온 요청만 받는다(터미널과 같은 가림, hostGuard.ts). 예제 · 시험은 판단만 하고 Finder · 터미널을 띄우지 않는다
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import * as C from '@rw/core/contract/agentChats'
import type { AgentChats } from '../agentChats.js'
import { replies } from '../contract.js'
import { sameComputer } from '../hostGuard.js'
import { t } from '../i18n.js'
import { revealInFinder } from '../materials.js'
import { WorkbenchError } from '../workbench.js'

const fromHere = (req: FastifyRequest) => sameComputer({ headers: req.headers, remoteAddress: req.socket?.remoteAddress })

/** 셸의 작은따옴표 글: 안의 ' 는 '\'' 로 */
export const shellQuote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`

/** 터미널에 칠 명령 한 줄: 작업 폴더로 가서, 그 대화의 계정 폴더(더한 계정이면 CLAUDE_CONFIG_DIR)로 그 세션을 잇는다 */
export function resumeLine(o: { dir: string; session: string; env: Record<string, string> }): string {
  // 세션 id는 글자 · 숫자로 시작(-로 시작하면 claude가 옵션으로 읽는다), 폴더 · 환경 값에는 제어 글자가 없어야 한다(터미널이 글자로 받아 줄을 끊을 수 있다, 11/30 검토)
  if (!/^[A-Za-z0-9][\w-]*$/.test(o.session)) throw new WorkbenchError(400, t('세션 id가 맞지 않습니다', 'Invalid session id'))
  // eslint-disable-next-line no-control-regex
  const bad = /[\x00-\x1f\x7f]/
  if (bad.test(o.dir) || Object.values(o.env).some((v) => bad.test(v))) throw new WorkbenchError(400, t('폴더 이름에 쓸 수 없는 글자가 있습니다', 'The folder name has characters that cannot be used'))
  // 빈 값 = 「이 컴퓨터」 계정(claudeAccounts.ts env): 적지 않는다. CLAUDE_CONFIG_DIR=''로 적으면 Claude Code가 로그인을 찾지 못한다
  const env = Object.entries(o.env).filter(([k, v]) => v && /^[A-Z_][A-Z0-9_]*$/.test(k)).map(([k, v]) => `${k}=${shellQuote(v)} `).join('')
  return `cd ${shellQuote(o.dir)} && ${env}claude --resume ${o.session}`
}

/** 맥 터미널 새 창에서 한 줄을 돌린다. 글은 AppleScript에 끼워 넣지 않고 인자로 넘긴다 */
function runInTerminal(line: string): Promise<void> {
  const script = ['on run argv', 'tell application "Terminal"', 'activate', 'do script (item 1 of argv)', 'end tell', 'end run']
  return new Promise((resolve, reject) => execFile('osascript', [...script.flatMap((l) => ['-e', l]), line], { timeout: 30_000 }, (e) => (e ? reject(new WorkbenchError(500, e.message)) : resolve())))
}

export function registerChatOutside(app: FastifyInstance, chats: Pick<AgentChats, 'outsideOf'>, opts: { sandbox?: boolean }): void {
  const launch = !opts.sandbox && !process.env.VITEST
  const guard = (req: FastifyRequest) => {
    if (!fromHere(req)) throw new WorkbenchError(403, t('이 컴퓨터에서 연 화면에서만 엽니다', 'This works only in a window opened on this computer'))
  }
  const folderOf = (id: string) => {
    const o = chats.outsideOf(id)
    if (!o.dir || !fs.existsSync(o.dir)) throw new WorkbenchError(404, t('작업 폴더가 없습니다 (치웠거나 옮겼습니다)', 'The work folder is gone (tidied or moved)'))
    return o
  }

  /** 작업 폴더를 Finder에서 보기 */
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/reveal', replies(C.ChatOutside), async (req): Promise<C.ChatOutside> => {
    guard(req)
    const o = folderOf(req.params.id)
    if (launch) await revealInFinder(o.dir)
    return { ok: true }
  })

  /** 터미널에서 이어 하기 (맥): 그 대화의 Claude Code 세션을 작업 폴더에서 claude --resume으로 */
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/terminal', replies(C.ChatOutside), async (req): Promise<C.ChatOutside> => {
    guard(req)
    if (process.platform !== 'darwin' && launch) throw new WorkbenchError(501, t('맥에서만 터미널에서 이어 할 수 있습니다', 'Continuing in Terminal works only on a Mac'))
    const o = folderOf(req.params.id)
    // Codex · Gemini · 사용자가 더한 에이전트(x-이름)의 세션을 claude --resume에 넘기지 않는다
    if (o.agent && o.agent !== 'claude-code') throw new WorkbenchError(400, t('Claude Code 대화만 터미널에서 이어 할 수 있습니다', 'Only Claude Code conversations continue in Terminal'))
    if (!o.session) throw new WorkbenchError(409, t('아직 이어 할 세션이 없습니다 (첫 차례가 끝나면 생깁니다)', 'No session to continue yet (it appears after the first turn)'))
    // 앱의 에이전트가 같은 세션을 쓰는 동안 두 곳에서 이어 쓰면 대화가 엇갈린다
    if (o.running) throw new WorkbenchError(409, t('대화가 일하는 중입니다. 차례가 끝난 뒤 이어 하세요', 'The conversation is working. Continue after its turn ends'))
    const line = resumeLine({ dir: o.dir, session: o.session, env: o.env })
    if (launch) await runInTerminal(line)
    return { ok: true }
  })
}
