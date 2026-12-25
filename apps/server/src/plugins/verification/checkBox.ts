/**
 * 검사 명령을 가두는 격리 (명세 123 차례 3). 사용자가 명령을 허락했어도 Lean 코드는 지을 때 아무 프로그램이나 돌릴 수 있고, 그 코드는 에이전트가 쓴다.
 * 쓰기는 앱이 둔 사본의 .lake와 이번 검사의 임시 폴더만, 인터넷과 다른 프로그램에게 시키는 길은 막는다. 사용자의 파일이 있는 곳은 read에 적은 곳(elan)만 읽는다:
 * 검사의 결과는 저장소에 커밋되므로, 인터넷이 없어도 읽은 것이 밖으로 나갈 수 있다.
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

/** 읽지 못하는 곳: 사용자들의 집, 다른 디스크, 다른 앱의 임시 파일 */
const HIDDEN = ['/Users', '/Volumes', '/private/tmp', '/private/var/tmp', '/private/var/folders']

export interface BoxInput { /** 사본의 뿌리 (읽기) */ tree: string; writable: string[]; configDir: string; /** 읽지 못하는 곳 가운데 다시 여는 곳 */ read: string[]; /** 라이브러리 받기: https만 연다 */ net?: true }
/** 이 컴퓨터의 Lean이 깔린 곳 (없으면 깔릴 곳) */
export const elanHome = (home0 = path.join(os.homedir(), '.elan')) => real(home0)
/** 인터넷 이름 풀기와 인증서 확인에 쓰는 시스템 서비스 */
const NET_SERVICES = ['com.apple.trustd', 'com.apple.trustd.agent', 'com.apple.SystemConfiguration.configd', 'com.apple.SystemConfiguration.DNSConfiguration']
/** writable은 적힌 자리 그대로 연다: 끝이 링크로 바뀌어 있어도 가리키는 곳은 열리지 않는다 (부르는 쪽이 실제 경로로 준다) */
export function checkProfile(o: BoxInput): string {
  return ['(version 1)', '(allow default)',
    ...(o.net ? ['(deny mach-lookup)', `(allow mach-lookup ${NET_SERVICES.map((s) => `(global-name "${s}")`).join(' ')})`, '(deny network-inbound)',
      // 소켓으로 이 컴퓨터의 다른 프로그램(docker · gpg-agent)에게 시키지 못하게 한다. 이름 풀기의 소켓만 연다
      '(deny network-outbound (remote unix-socket))', '(allow network-outbound (literal "/private/var/run/mDNSResponder"))',
      // https만: 이 컴퓨터의 다른 서버는 127.0.0.1이 아닌 자기 주소로도 닿는다
      '(deny network-outbound (remote ip "*:*"))',
      // 여는 줄이 맨 끝이고 한 조건이다: 443을 연 뒤에 localhost나 소켓을 막는 줄을 두면 맥이 443까지 모두 막는다 (2026-12-26 실제로 돌려 확인)
      '(allow network-outbound (require-all (remote tcp "*:443") (require-not (remote ip "localhost:*"))))'] : ['(deny network*)', '(deny mach-lookup)']), '(deny appleevent-send)', '(deny signal)', '(allow signal (target same-sandbox))',
    // 다른 프로세스의 환경 변수와 인자(열쇠가 든 것이 있다)를 보지 못한다
    '(deny process-info*)', '(allow process-info* (target same-sandbox))', '(deny sysctl-read (sysctl-name-prefix "kern.procargs"))',
    '(deny file-write*)', `(allow file-write* ${o.writable.map(under).join(' ')} (literal "/dev/null"))`,
    // 하드 링크는 쓰기와 따로 판정된다: 바깥 파일을 쓰는 자리에 링크하면 그 이름으로 고칠 수 있다
    '(deny file-link)', `(allow file-link ${o.writable.map(under).join(' ')})`,
    `(deny file-read-data ${[real(o.configDir), ...homeDenied(), real(os.homedir()), ...HIDDEN].map(under).join(' ')})`,
    `(allow file-read-data ${[o.tree, ...o.writable, ...o.read.map(real)].map(under).join(' ')})`,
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
