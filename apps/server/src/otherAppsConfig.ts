/**
 * 다른 앱 목록 (12/8 사용자 결정 「서버 코드에 박힌 다른 앱 목록을 사용자 설정으로」): 이 컴퓨터에만 있는 파일 ~/.config/research-workspace/other-apps.yaml의 otherApps.
 * config.yaml에 두지 않는 까닭: config.yaml은 개인 저장소와 양쪽으로 맞춰(backup.ts) GitHub 쪽만 바뀌면 맥 파일을 덮는다.
 * checks의 명령은 그대로 실행되므로, 개인 저장소에 올릴 수 있는 누구든 이 컴퓨터에 명령을 심을 수 있게 된다. 이 파일은 백업 · 동기화 대상이 아니다.
 * 신뢰: 이 파일을 쓸 수 있으면 그 명령을 이 컴퓨터에서 돌릴 수 있다. 앱 화면 · API에는 쓰는 길이 없고, 에이전트가 이 폴더를 고치는 명령 · 편집은
 * 「늘」 없이 사용자가 한 번씩 허락해야 한다(agentPolicy.ts: 작업 폴더 밖 · 보호 경로). 그 카드를 허락하면 에이전트도 쓸 수 있다.
 * 고위험 영역(highRisk) · 소개 조각(about) · 그림 워크플로는 설정으로 둘 수 없다: appWorktree.ts otherApps가 칸을 골라 프로필을 만든다
 */
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { z } from 'zod'

export const OTHER_APPS_FILE = 'other-apps.yaml'

const text = z.string().min(1).max(4000)
const OtherAppCheck = z.strictObject({
  name: z.string().regex(/^[\w.-]{1,60}$/),
  /** 이 파일 · 폴더가 그 앱 저장소에 있을 때만 돈다 (저장소 기준 상대 경로) */
  needs: z.string().min(1).max(500).refine((p) => !path.isAbsolute(p) && !p.split(/[\\/]/).includes('..'), 'relative path inside the app'),
  cmd: z.string().min(1).max(500),
  /** "{appRoot}"는 args 안에서만 도는 앱 저장소 경로로 바꾼다 (cmd · needs · env는 그대로) */
  args: z.array(text).max(50).default([]),
  env: z.record(z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/), z.string().max(4000)).optional(),
})
export const OtherAppEntry = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/),
  name: z.string().min(1).max(80),
  /** 그 앱 저장소의 절대 경로. .git이 있고 이 앱이 아닐 때만 쓴다 (appWorktree.ts otherApps) */
  root: z.string().refine((p) => path.isAbsolute(p), 'absolute path'),
  brief: z.array(text).max(30).optional(),
  ciPaths: z.array(z.string().min(1).max(500)).max(100).optional(),
  ciWaitMin: z.number().int().min(1).max(240).optional(),
  selfHosted: z.boolean().optional(),
  maxChats: z.number().int().min(1).max(20).optional(),
  checks: z.array(OtherAppCheck).max(20).default([]),
})
export type OtherAppEntry = z.infer<typeof OtherAppEntry>

export type Warn = (msg: string) => void
const consoleWarn: Warn = (m) => console.warn(m)

/** 설정 폴더의 other-apps.yaml에서 쓸 줄만. 파일이 없으면 빈 목록, YAML이 깨졌거나 맨 위가 객체가 아니면 알리고 빈 목록 */
export function otherAppsIn(configDir: string, warn: Warn = consoleWarn): OtherAppEntry[] {
  const file = path.join(configDir, OTHER_APPS_FILE)
  if (!fs.existsSync(file)) return []
  let raw: unknown
  try { raw = YAML.parse(fs.readFileSync(file, 'utf8')) } catch (e) { warn(`[other-apps] ${OTHER_APPS_FILE} is not valid YAML: ignored (${(e instanceof Error ? e.message : String(e)).split('\n')[0]})`); return [] }
  if (raw === null || raw === undefined) return []
  const doc = z.looseObject({ otherApps: z.unknown() }).safeParse(raw)
  if (!doc.success) { warn(`[other-apps] ${OTHER_APPS_FILE}: the top level must be a mapping with otherApps: ignored`); return [] }
  return otherAppsOf(doc.data.otherApps, warn)
}

/** otherApps 값에서 스키마에 맞는 줄만 (틀린 줄 · 겹친 id는 버리고 warn으로 알린다). 이 앱을 가리키는 줄은 appWorktree.ts otherApps가 거른다 */
export function otherAppsOf(raw: unknown, warn: Warn = consoleWarn): OtherAppEntry[] {
  if (raw === undefined || raw === null) return []
  if (!Array.isArray(raw)) { warn('[other-apps] otherApps is not a list: ignored'); return [] }
  const out: OtherAppEntry[] = []
  raw.forEach((item, i) => {
    const r = OtherAppEntry.safeParse(item)
    if (!r.success) { warn(`[other-apps] otherApps[${i}] ignored: ${r.error.issues.map((x) => `${x.path.join('.') || '(entry)'}: ${x.message}`).join('; ')}`); return }
    if (out.some((a) => a.id === r.data.id)) { warn(`[other-apps] otherApps[${i}] ignored: duplicate id ${r.data.id}`); return }
    out.push(r.data)
  })
  return out
}
