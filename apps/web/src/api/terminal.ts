// ---------- 터미널 (이 컴퓨터의 셸, 서버 routes/terminal.ts) ----------
import type { TerminalShells, TerminalStatus } from '@rw/core/contract/terminal'
import { json, openWs, req } from './http'

export { TerminalOutput } from '@rw/core/contract/terminal'
export type { TerminalInput, TerminalShell, TerminalStatus } from '@rw/core/contract/terminal'
export const terminalApi = {
  status: () => req('/api/terminal').then((r) => json<TerminalStatus>(r)),
  /** 이 컴퓨터에 열려 있는 셸 (화면을 떠나도 남는다) */
  shells: () => req('/api/terminal/shells').then((r) => json<TerminalShells>(r)),
  end: (id: string) => req(`/api/terminal/shells/${encodeURIComponent(id)}`, { method: 'DELETE' }).then((r) => json<TerminalShells>(r)),
  /** 셸 하나를 잇는 웹소켓. open은 이을 셸의 id나 'new'(새 셸), 없으면 rid의 마지막 셸(없으면 rid의 폴더에서 새로, 폴더를 모르면 홈). new와 device면 그 기기에 ssh로 */
  socket: (rid: string | undefined, cols: number, rows: number, { open, device }: { open?: string | undefined; device?: string | undefined } = {}) =>
    openWs(`/api/terminal/ws?${new URLSearchParams({ ...(rid && { rid }), ...(open && { open }), ...(device && { device }),cols: String(cols), rows: String(rows) })}`),
}
