/**
 * 검사 명령을 가두는 격리 (명세 123 차례 3). 사용자가 명령을 허락했어도 Lean 코드는 지을 때 아무 프로그램이나 돌릴 수 있고, 그 코드는 에이전트가 쓴다.
 * 쓰기는 앱이 둔 사본의 .lake와 이번 검사의 임시 폴더만, 인터넷과 다른 프로그램에게 시키는 길은 막고, 앱 설정과 홈의 열쇠는 읽지 못한다.
 * 맥에서만 띄운다. 격리를 띄울 수 없는 컴퓨터에서는 검사를 돌리지 않는다.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { sandboxReady } from '../../agentIsolation.js'
import { homeDenied } from '../../agentSandbox.js'
import { t } from '../../i18n.js'

const real = (p: string) => { try { return fs.realpathSync.native(p) } catch { return path.resolve(p) } }
const under = (p: string) => `(subpath "${p.replace(/[\\"]/g, '\\$&')}")`

/** 인터넷을 연 격리에서 읽지 못하는 곳: 사용자들의 집, 다른 디스크, 다른 앱의 임시 파일 */
const NET_HIDDEN = ['/Users', '/Volumes', '/private/tmp', '/private/var/folders']

export interface BoxInput { /** 사본의 뿌리 (읽기) */ tree: string; writable: string[]; configDir: string; /** 라이브러리 받기: 인터넷을 열고, 대신 사용자 파일이 있는 곳은 read만 읽는다 */ net?: { read: string[] } }
/** 인터넷 이름 풀기와 인증서 확인에 쓰는 시스템 서비스 */
const NET_SERVICES = ['com.apple.trustd', 'com.apple.trustd.agent', 'com.apple.SystemConfiguration.configd', 'com.apple.SystemConfiguration.DNSConfiguration']
/** writable은 적힌 자리 그대로 연다: 끝이 링크로 바뀌어 있어도 가리키는 곳은 열리지 않는다 (부르는 쪽이 실제 경로로 준다) */
export function checkProfile(o: BoxInput): string {
  return ['(version 1)', '(allow default)',
    ...(o.net ? ['(deny mach-lookup)', `(allow mach-lookup ${NET_SERVICES.map((s) => `(global-name "${s}")`).join(' ')})`, '(deny network-inbound)', '(deny network-outbound (remote ip "localhost:*"))',
      // 소켓으로 이 컴퓨터의 다른 프로그램(docker · gpg-agent)에게 시키지 못하게 한다. 이름 풀기의 소켓만 연다
      '(deny network-outbound (remote unix-socket))', '(allow network-outbound (literal "/private/var/run/mDNSResponder"))'] : ['(deny network*)', '(deny mach-lookup)']), '(deny appleevent-send)', '(deny signal)', '(allow signal (target same-sandbox))',
    '(deny file-write*)', `(allow file-write* ${o.writable.map(under).join(' ')} (literal "/dev/null"))`,
    `(deny file-read-data ${[real(o.configDir), ...homeDenied(), ...(o.net ? [real(os.homedir()), ...NET_HIDDEN] : [])].map(under).join(' ')})`,
    `(allow file-read-data ${[o.tree, ...o.writable, ...(o.net?.read ?? []).map(real)].map(under).join(' ')})`,
  ].join('\n')
}

/** 이 컴퓨터에서 검사를 돌릴 수 없는 까닭 */
export function boxBlocked(): string | undefined {
  if (process.platform !== 'darwin') return t('검사를 가둘 격리가 아직 맥에만 있습니다', 'The sandbox for checks is only on macOS for now')
  const s = sandboxReady()
  return s.ready ? undefined : s.why
}
export type Box = (o: BoxInput) => { file: string; args: string[] }
export const macBox: Box = (o) => ({ file: '/usr/bin/sandbox-exec', args: ['-p', checkProfile(o)] })
