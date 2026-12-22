/**
 * 검사 명령을 가두는 격리 (명세 123 차례 3). 사용자가 명령을 허락했어도 Lean 코드는 지을 때 아무 프로그램이나 돌릴 수 있고, 그 코드는 에이전트가 쓴다.
 * 쓰기는 Lean 폴더의 .lake와 이번 검사의 임시 폴더만, 인터넷과 다른 프로그램에게 시키는 길은 막고, 앱 설정과 홈의 열쇠는 읽지 못한다.
 * 맥에서만 띄운다. 격리를 띄울 수 없는 컴퓨터에서는 검사를 돌리지 않는다.
 */
import fs from 'node:fs'
import path from 'node:path'
import { sandboxReady } from '../../agentIsolation.js'
import { homeDenied } from '../../agentSandbox.js'
import { t } from '../../i18n.js'

const real = (p: string) => { try { return fs.realpathSync.native(p) } catch { return path.resolve(p) } }
const under = (p: string) => `(subpath "${p.replace(/[\\"]/g, '\\$&')}")`

export function checkProfile(o: { writable: string[]; configDir: string }): string {
  return ['(version 1)', '(allow default)',
    '(deny network*)', '(deny mach-lookup)', '(deny appleevent-send)', '(deny signal)', '(allow signal (target same-sandbox))',
    '(deny file-write*)', `(allow file-write* ${o.writable.map((p) => under(real(p))).join(' ')} (literal "/dev/null"))`,
    `(deny file-read-data ${[real(o.configDir), ...homeDenied()].map(under).join(' ')})`,
    `(allow file-read-data ${o.writable.map((p) => under(real(p))).join(' ')})`,
  ].join('\n')
}

/** 이 컴퓨터에서 검사를 돌릴 수 없는 까닭 */
export function boxBlocked(): string | undefined {
  if (process.platform !== 'darwin') return t('검사를 가둘 격리가 아직 맥에만 있습니다', 'The sandbox for checks is only on macOS for now')
  const s = sandboxReady()
  return s.ready ? undefined : s.why
}
export type Box = (o: { writable: string[]; configDir: string }) => { file: string; args: string[] }
export const macBox: Box = (o) => ({ file: '/usr/bin/sandbox-exec', args: ['-p', checkProfile(o)] })
