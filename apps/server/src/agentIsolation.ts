// 설정 › 에이전트 › 대화 기본 설정 › 대화 종류별 설정의 「격리」 칸 (12/1 시안 「에이전트 설정 탭 넷」 2절, 보기만):
// 그 종류의 Claude 대화가 OS 격리(agentSandbox.ts) 안에서 도는지와, 이 컴퓨터가 격리를 띄울 수 있는지. 대화가 도는 컴퓨터가 계산한다.
// 격리를 넣는 판단은 agentSandbox.ts의 sandboxForRun이 한다: 앱 고치기 대화(피드백 처리 · 화면 대화 포함)는 스위치를 켰을 때만 넣는다 (appBox.ts, 명세 58). 이 표는 그것을 보일 뿐이다
import fs from 'node:fs'
import path from 'node:path'
import { kindIsolated, type ConvKind } from '@rw/core'
import { Isolation } from '@rw/core/contract/settings'
import { appBoxOn } from './appBox.js'
import { t } from './i18n.js'

/** on = 격리 안, off = 밖, follow = 맡은 일을 따름 (하위 대화: 앱 고치기면 밖, 프로젝트면 안) */
export const KIND_ISOLATION: Record<ConvKind, 'on' | 'off' | 'follow'> = { central: 'on', project: 'on', sub: 'follow', feedback: 'off', screen: 'off', app: 'off', record: 'on' }

const onPath = (bin: string, env: NodeJS.ProcessEnv) => (env.PATH ?? '').split(path.delimiter).some((d) => d && fs.existsSync(path.join(d, bin)))

/**
 * 이 컴퓨터가 격리를 띄울 수 있나. 에이전트 라이브러리는 못 띄우면 격리 없이 돈다(failIfUnavailable: false): 그때 까닭을 보인다.
 * 맥은 sandbox-exec, 리눅스는 bwrap · socat이 있어야 한다. RW_AGENT_SANDBOX=0이면 꺼 둔 것
 */
export function sandboxReady(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform, exists: (p: string) => boolean = fs.existsSync): { ready: boolean; why?: string } {
  if (env.RW_AGENT_SANDBOX === '0') return { ready: false, why: t('RW_AGENT_SANDBOX=0으로 꺼 둠', 'Turned off with RW_AGENT_SANDBOX=0') }
  if (platform === 'darwin') return exists('/usr/bin/sandbox-exec') ? { ready: true } : { ready: false, why: t('sandbox-exec이 없음', 'sandbox-exec is missing') }
  if (platform === 'linux') {
    const missing = ['bwrap', 'socat'].filter((b) => !onPath(b, env))
    return missing.length ? { ready: false, why: t(`${missing.join(' · ')}이 없음`, `${missing.join(' and ')} not installed`) } : { ready: true }
  }
  return { ready: false, why: t('이 운영체제에서는 띄우지 못함', 'Not available on this operating system') }
}

/** 이 컴퓨터의 격리 칸 값 */
export const isolationHere = (): Isolation => ({ ...sandboxReady(), ...(process.platform === 'linux' && { unproven: true as const }), kinds: { ...KIND_ISOLATION, ...(appBoxOn() && { sub: 'on', feedback: 'on', screen: 'on', app: 'on' }) } })

/** 이 컴퓨터에서 여는 그 종류의 Claude 대화가 격리되어 도나 (새 설치의 시작 권한, agentStartTrust.ts) */
export const startsIsolated = (kind: ConvKind, rid: string): boolean => kindIsolated(isolationHere(), kind, rid)

/** 서버가 보낸 설정 응답의 격리 칸 (옛 서버는 없음) */
export function isolationFrom(raw: unknown): Isolation | undefined {
  const v = raw && typeof raw === 'object' && 'isolation' in raw ? raw.isolation : undefined
  const got = Isolation.safeParse(v)
  return got.success ? got.data : undefined
}
