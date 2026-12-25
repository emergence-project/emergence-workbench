// 환경의 폴더 (명세 138)에서 설정 파일과 격리가 함께 쓰는 조각. 앱의 다른 파일을 불러오지 않는 잎 파일이다: envFolders.ts가 격리와 설정을 불러와, 거기에 두면 서로 물린다 (importCycles.test.ts)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { CHAT_ENVS, type ChatEnv } from '@rw/core'

/** 사용자가 더한 폴더 하나. path는 더할 때 링크를 푼 실제 자리다 */
export interface AddedFolder { path: string; access: 'read' | 'write' }
export type EnvFolders = Partial<Record<ChatEnv, AddedFolder[]>>

/** 설정 파일에서 읽은 값: 모르는 모양은 버린다 */
export function normalizeEnvFolders(raw: unknown): EnvFolders {
  const at = (x: unknown, key: string): unknown => (x && typeof x === 'object' ? Reflect.get(x, key) : undefined)
  const of = (v: unknown): AddedFolder[] => (Array.isArray(v) ? v : []).flatMap((x: unknown) => {
    const dir = at(x, 'path'), access = at(x, 'access')
    return typeof dir === 'string' && path.isAbsolute(dir) && (access === 'read' || access === 'write') ? [{ path: dir, access }] : []
  })
  const out: EnvFolders = {}
  for (const env of CHAT_ENVS) { const l = of(at(raw, env)); if (l.length) out[env] = l }
  return out
}

/** 「이 대화만」 허락한 폴더를 그 대화의 「늘 허락한 것」에 두는 열쇠 (agentEnvAsk.ts) */
export const folderKey = (f: AddedFolder): string => `folder:${f.access}:${f.path}`
export function folderOfKey(key: string): AddedFolder | undefined {
  const m = /^folder:(read|write):(\/.*)$/s.exec(key)
  return m ? { access: m[1] === 'write' ? 'write' : 'read', path: m[2]! } : undefined
}

/** 지금의 실제 자리. 없으면 적힌 대로 */
export const realAt = (p: string): string => { try { return fs.realpathSync.native(p) } catch { return path.resolve(p) } }

/** 맥에서 통째로 닫는 곳: 홈 · 다른 사용자 · 다른 디스크 · 임시 폴더. 시스템 폴더는 연다 (닫으면 git과 파이썬이 돌지 않는다) */
export const wallRoots = (home = os.homedir()): string[] => [...new Set([realAt(home), '/Users', '/Volumes', '/private/tmp', '/private/var/folders'])]
