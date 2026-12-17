/**
 * 연구 대화의 앱 전용 캐시 폴더 (12/15 하네스 1단계, 설계 「연구 에이전트 하네스 설계」 구현 순서 1).
 * 격리(agentSandbox.ts)는 작업 폴더와 임시 폴더만 쓰게 해서 uv · pip · matplotlib · Julia · elan 이 홈의 캐시에 쓰다 막혔다.
 * 홈 폴더는 열지 않고, 앱 설정 폴더 밖에 캐시 폴더 하나를 두어 격리의 쓰기를 거기에만 열고 환경 변수로 도구를 그리로 돌린다.
 * - 대화끼리 같이 쓴다 (한 번 받은 패키지를 다시 받지 않게). 컴퓨터마다 따로다 (경로를 그 컴퓨터에서 다시 계산)
 * - 격리를 못 띄우는 컴퓨터(윈도우 등)에서도 환경 변수는 준다 (캐시 자리를 같게)
 * - 앱 설정 폴더 안이면(RW_CONFIG_DIR 을 그렇게 잡은 경우) 쓰지 않는다: 설정 폴더는 격리가 읽기도 막는다
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { isInside } from './fsutil.js'

/** 이 컴퓨터의 캐시 폴더 자리: RW_AGENT_CACHE_DIR, 맥은 ~/Library/Caches, 그 밖은 XDG_CACHE_HOME 또는 ~/.cache 아래 */
export function agentCacheDir(o: { env?: NodeJS.ProcessEnv; home?: string; platform?: NodeJS.Platform } = {}): string {
  const env = o.env ?? process.env
  const home = o.home ?? os.homedir()
  if (env.RW_AGENT_CACHE_DIR) return path.resolve(env.RW_AGENT_CACHE_DIR)
  const base = (o.platform ?? process.platform) === 'darwin' ? path.join(home, 'Library', 'Caches') : env.XDG_CACHE_HOME ? path.resolve(env.XDG_CACHE_HOME) : path.join(home, '.cache')
  return path.join(base, 'emergence-workbench', 'agents')
}

/**
 * 캐시 폴더로 돌리는 환경 변수. Julia 는 첫 자리에만 쓰므로 홈의 ~/.julia 는 뒤에 두어 깔린 것을 읽기만 한다.
 * JULIA_STARTUP_FILE=no: 캐시 안에 생긴 startup.jl 이 대화마다 돌지 않게
 */
export function agentCacheEnv(dir: string, home = os.homedir()): Record<string, string> {
  const at = (sub: string) => path.join(dir, sub)
  return {
    UV_CACHE_DIR: at('uv'),
    PIP_CACHE_DIR: at('pip'),
    MPLCONFIGDIR: at('matplotlib'),
    XDG_CACHE_HOME: at('xdg'),
    JULIA_DEPOT_PATH: [at('julia'), path.join(home, '.julia')].join(path.delimiter),
    JULIA_STARTUP_FILE: 'no',
    ELAN_HOME: at('elan'),
    HF_HOME: at('huggingface'),
    TORCH_HOME: at('torch'),
  }
}

/** 대화 하나에 줄 캐시: 폴더를 만들고(못 만들면 없음) 자리와 환경 변수를 돌려준다. 설정 폴더 안이면 없음 */
export function agentCacheFor(configDir: string, o: { env?: NodeJS.ProcessEnv; home?: string; platform?: NodeJS.Platform } = {}): { dir: string; env: Record<string, string> } | undefined {
  const dir = agentCacheDir(o)
  if (isInside(path.resolve(configDir), dir)) return undefined
  try { fs.mkdirSync(dir, { recursive: true }) } catch { return undefined }
  return { dir, env: agentCacheEnv(dir, o.home) }
}
