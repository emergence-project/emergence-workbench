// 계정 하나의 로그아웃 명령(`claude auth logout` · `codex logout`)을 돌린다 (12/26 피드백 「기본 로그인의 변경/삭제 … 로그아웃」, claudeAccounts.ts logout)
import { execFile } from 'node:child_process'
import { claudeEnv } from './ask.js'

/**
 * 못 했으면 그 까닭, 했으면 undefined. dir = 더한 계정의 폴더.
 * 기기 기본 로그인(dir 없음)에는 폴더를 못 박지 않는다: ~/.claude를 CLAUDE_CONFIG_DIR로 주면 다른 로그인을 찾는다 (claudeAccounts.ts usageEnv).
 * claudeEnv가 넣은 기본 계정의 폴더도 뺀다: 그대로 두면 기기 기본 로그인 대신 그 계정이 로그아웃된다
 */
export function runLogout(cli: string, args: string[], envVar: 'CLAUDE_CONFIG_DIR' | 'CODEX_HOME', dir: string | undefined): Promise<string | undefined> {
  const env = { ...claudeEnv() }, at = dir ?? process.env[envVar]
  if (at) env[envVar] = at
  else delete env[envVar]
  return new Promise((resolve) => {
    execFile(cli, args, { env, timeout: 15_000, windowsHide: true }, (e, out, err) => resolve(e ? `${out}\n${err}`.trim().split('\n').at(-1)?.slice(0, 300) || e.message : undefined))
  })
}
