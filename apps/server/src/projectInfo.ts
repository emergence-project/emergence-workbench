import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { charCount, parseCardFigureRef } from '@rw/core'
import { PROJECT_SUMMARY_MAX } from '@rw/core/contract/research'
import { WorkbenchError, type Workbench } from './workbench.js'
import { t } from './i18n.js'
import { STANDARD_FOLDERS } from './projectFolders.js'
import { editResearchYaml, researchHash } from './researchYaml.js'

/** 앱에서 바로 고칠 수 있는 프로젝트 정보 (workbench/research.yaml의 맨 위 칸) */
export interface InfoPatch { title?: unknown; question?: unknown; summary?: unknown; started?: unknown; image?: unknown; folders?: unknown; /** 고른 칸만, null은 지움 (명세 163) */ outputFormats?: Record<string, string | null | undefined> | undefined }

/** 프로젝트 카드 그림으로 쓸 수 있는 파일 */
export const PROJECT_IMAGE_EXT = /\.(svg|png|jpe?g|webp|gif)$/i

const FORMATS = 'output-formats'
const isMap = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const sorted = (v: unknown) => Object.entries(isMap(v) ? v : {}).sort(([a], [b]) => a.localeCompare(b))

const oneLine = (v: string) => v.replace(/\s+/g, ' ').trim()

/** 카드에 보이는 짧은 설명: 한 줄, 80자까지. 저장 · 만들기 · 에이전트의 제안이 함께 쓴다 */
export function projectSummary(v: unknown): string {
  if (typeof v !== 'string') throw new WorkbenchError(400, t('짧은 설명은 글이어야 함', 'The short description must be text'))
  const line = oneLine(v)
  if (charCount(line) > PROJECT_SUMMARY_MAX) throw new WorkbenchError(400, t(`짧은 설명은 ${PROJECT_SUMMARY_MAX}자까지 (지금 ${charCount(line)}자)`, `The short description is ${charCount(line)} characters; the limit is ${PROJECT_SUMMARY_MAX}`))
  return line
}

/** 카드 그림 값: 저장소 기준 경로면 저장소 안의 그림 파일인지 본다. 저장(아래)과 에이전트의 제안(agentInfoCard.ts)이 함께 쓴다 */
export function projectImage(repo: string, image: string): string {
  const rel = image.trim()
  if (rel && !parseCardFigureRef(rel)) {
    const abs = path.resolve(repo, rel)
    if (!abs.startsWith(repo + path.sep) || !PROJECT_IMAGE_EXT.test(rel) || !fs.existsSync(abs)) throw new WorkbenchError(400, t(`저장소 안의 그림 파일(svg·png·jpg)이 아님: ${rel}`, `Not a picture file (svg, png, jpg) in the repository: ${rel}`))
  }
  return rel
}

/** 고유 폴더 줄 ("폴더 — 설명"). agent:check(agentCheck.ts)가 오류로 보는 꼴은 받지 않는다. 저장과 에이전트의 제안이 함께 쓴다 */
export function ownFolders(v: unknown): string[] {
  if (!Array.isArray(v) || !v.every((x) => typeof x === 'string')) throw new WorkbenchError(400, t('고유 폴더는 글의 목록이어야 함', 'folders must be a list of text'))
  const lines = v.map(oneLine).filter(Boolean), names = lines.map((l) => l.split(/\s+[—-]\s+/)[0]!.trim().replace(/\/+$/, ''))
  for (const n of names) {
    if (!n || n.includes('/') || n.startsWith('.')) throw new WorkbenchError(400, t(`고유 폴더에는 맨 위 폴더 이름만 적습니다: ${n}`, `folders takes top-level folder names only, as "folder — description": ${n}`))
    if (STANDARD_FOLDERS.some((f) => f.name === n)) throw new WorkbenchError(400, t(`표준 폴더는 적지 않습니다: ${n}`, `Standard folders are not listed in folders: ${n}`))
  }
  const twice = names.find((n, i) => names.indexOf(n) !== i)
  if (twice) throw new WorkbenchError(400, t(`같은 폴더가 두 번 있습니다: ${twice}`, `The folder is listed twice: ${twice}`))
  return lines
}

/**
 * research.yaml의 title·question·summary·started·image·folders·output-formats만 바꾼다. 다른 칸(sources 등)과 주석은 그대로 둔다.
 * workbench/ 안 파일만 쓰므로 저장소의 원고·문서는 건드리지 않는다.
 */
export function setResearchInfo(wb: Workbench, patch: InfoPatch, baseHash: unknown): { ok: true; hash: string } | { ok: false; currentHash: string } {
  const next: Record<string, string | string[]> = {}
  if (patch.title !== undefined) {
    if (typeof patch.title !== 'string' || !oneLine(patch.title)) throw new WorkbenchError(400, t('제목이 비어 있음', 'The title is empty'))
    next.title = oneLine(patch.title)
  }
  if (patch.question !== undefined) {
    if (typeof patch.question !== 'string') throw new WorkbenchError(400, t('설명은 글이어야 함', 'The description must be text'))
    next.question = patch.question.trim()
  }
  if (patch.summary !== undefined) next.summary = projectSummary(patch.summary)
  if (patch.started !== undefined) {
    if (typeof patch.started !== 'string' || (patch.started.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(patch.started.trim()))) throw new WorkbenchError(400, t('시작일은 YYYY-MM-DD', 'The start date must be YYYY-MM-DD'))
    next.started = patch.started.trim()
  }
  if (patch.image !== undefined) {
    // 라이브러리 참조는 라우트에서 범위·존재를 확인한다. 예전 저장소 기준 경로도 계속 받는다
    if (typeof patch.image !== 'string') throw new WorkbenchError(400, t('그림은 라이브러리 참조 또는 저장소 기준 경로', 'The picture must be a library reference or a path in the repository'))
    next.image = projectImage(wb.repo, patch.image)
  }
  if (patch.folders !== undefined) next.folders = ownFolders(patch.folders)
  const formats = Object.entries(patch.outputFormats ?? {}).filter((x): x is [string, string | null] => x[1] !== undefined)
  if (!Object.keys(next).length && !formats.length) throw new WorkbenchError(400, t('바꿀 칸이 없음', 'Nothing to change'))

  const current = researchHash(wb)
  if (baseHash !== current) return { ok: false, currentHash: current }
  const rest = (j: Record<string, unknown>) => JSON.stringify(Object.fromEntries(Object.entries(j).filter(([k]) => !(k in next) && !(formats.length && k === FORMATS))))
  // 다른 칸의 모양(흐름 목록 [a] · 긴 줄)을 바꾸지 않게 주제 저장(topics.ts)과 같은 설정으로 쓴다
  const toString = { flowCollectionPadding: false, lineWidth: 0 }
  editResearchYaml(wb, (doc) => {
    const before = (doc.toJS() ?? {}) as Record<string, unknown>
    for (const [k, v] of Object.entries(next)) {
      if ((k === 'image' || k === 'folders' || k === 'summary') && !v.length) doc.delete(k)
      else doc.set(k, typeof v === 'string' ? v : doc.createNode(v))
    }
    // 만드는 형식은 고른 칸만 고치고, 모르는 칸은 남긴다. 하나도 남지 않으면 칸을 지운다
    const kept = isMap(before[FORMATS]) ? { ...before[FORMATS] } : {}
    if (formats.length) {
      if (!isMap(before[FORMATS])) doc.delete(FORMATS)
      for (const [k, v] of formats) {
        if (v === null) { delete kept[k]; if (doc.hasIn([FORMATS, k])) doc.deleteIn([FORMATS, k]) } else { kept[k] = v; doc.setIn([FORMATS, k], v) }
      }
      if (!Object.keys(kept).length) doc.delete(FORMATS)
    }
    // 고친 칸 말고는 그대로인지 확인 (쓰기 전에)
    const after = (YAML.parse(doc.toString(toString)) ?? {}) as Record<string, unknown>
    const same = !formats.length || JSON.stringify(sorted(after[FORMATS])) === JSON.stringify(sorted(kept))
    if (!same || rest(after) !== rest(before) || Object.entries(next).some(([k, v]) => typeof v === 'string' ? String(after[k] ?? '') !== v : JSON.stringify(after[k] ?? []) !== JSON.stringify(v))) {
      throw new WorkbenchError(409, t('research.yaml을 안전하게 고치지 못해 그대로 둠', 'Left as is: research.yaml could not be changed safely'))
    }
  }, toString)
  return { ok: true, hash: researchHash(wb) }
}
