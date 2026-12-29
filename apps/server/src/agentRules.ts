// 에이전트 규칙 모음 (MCP rules 도구, 2026-10-08): 일하기 전에 읽을 규칙이 여러 저장소에 흩어져 있어
// 에이전트가 찾아다니지 않게 앱 서버가 한 번에 돌려준다. 읽기만 한다.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { frontMatter } from '@rw/core'
import { homeShort } from './agentPaths.js'

/** 규칙 파일 하나가 이보다 크면 자른다 (에이전트가 읽는 양) */
const MAX = 64 * 1024

export interface RuleFile { file: string; text: string; truncated?: true }

/** body = 머리말(`---` 사이)을 떼고 본문만 */
function readRule(root: string, file: string, body = false): RuleFile | null {
  let text: string
  try { text = fs.readFileSync(path.join(root, file), 'utf8') } catch { return null }
  if (body) text = frontMatter(text)?.body ?? text
  return text.length > MAX ? { file, text: text.slice(0, MAX), truncated: true } : { file, text }
}

/**
 * 연구 저장소 맨 위의 AGENTS.md · CLAUDE.md. CLAUDE.md가 `@AGENTS.md` 한 줄처럼 다른 파일만 가리키면 뺀다
 * (같은 글을 두 번 돌려주지 않게). 머리말은 떼고 본문만 준다: 규칙 화면에서 잠근 파일(guideFiles.ts withLock)은
 * 앞에 `locked: true` 머리말이 붙어, 떼지 않으면 가리키기만 하는 파일을 알아보지 못하고 머리말 글자가 지침에 들어간다.
 */
export function projectRules(repo: string): RuleFile[] {
  const out: RuleFile[] = []
  for (const file of ['AGENTS.md', 'CLAUDE.md']) {
    const r = readRule(repo, file, true)
    if (!r || !r.text.trim()) continue
    if (/^(\s*@\S+\s*)+$/.test(r.text)) continue
    out.push(r)
  }
  return out
}

/** 연구 공통 규칙의 자리: 설정 폴더 안 개인 저장소 사본의 rules/research.md */
export const COMMON_RULES_FILE = path.join('personal', 'rules', 'research.md')

/** 연구 공통 규칙 파일의 절대 경로 (RW_COMMON_RULES가 앞선다). 설정 폴더도 없으면 '' */
export const commonRulesPath = (configDir: string | undefined): string =>
  process.env.RW_COMMON_RULES || (configDir ? path.join(configDir, COMMON_RULES_FILE) : '')

/**
 * 연구 공통 규칙 (2026-10-13 결정 "연구 저장소 폴더" R1): 모든 연구 저장소에 통하는 규칙을 프로젝트마다 복사하지 않고
 * 개인 저장소 한 곳에 둔다. 앱은 그 사본(설정 폴더 personal/)에서 읽기만 한다. RW_COMMON_RULES로 다른 파일을
 * 가리킬 수 있다(개인 저장소를 따로 받아 둔 클라우드 에이전트). 파일이 없거나 비면 null
 */
export function commonRules(configDir: string | undefined): RuleFile | null {
  const abs = commonRulesPath(configDir)
  if (!abs) return null
  const r = readRule(path.dirname(abs), path.basename(abs))
  return r && r.text.trim() ? { ...r, file: homeShort(abs) } : null
}

/** 앱에 실린 라이브러리 틀 (templates/shared-library). 설치판은 app/templates에 같은 자리로 묶인다 */
const TEMPLATE_LIBRARY = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../templates/shared-library')

/** README 글에서 `## concepts/`부터 다음 `## `까지. 없으면 null */
function conceptsSection(text: string): string | null {
  const lines = text.split('\n')
  const start = lines.findIndex((l) => /^##\s+concepts\//.test(l))
  if (start < 0) return null
  const end = lines.findIndex((l, i) => i > start && /^##\s/.test(l))
  return lines.slice(start, end < 0 ? undefined : end).join('\n').trim()
}

/**
 * 공유 라이브러리 README.md의 개념노트 절. README나 그 절이 없으면 앱에 실린 틀 README의 절을 기본 규칙으로 준다
 * (명세 55: 예전에는 README 전체, 곧 LaTeX 서식 설명을 규칙으로 건넸다). 라이브러리가 없으면 null
 */
export function conceptRules(lib: string | undefined, templateLib = TEMPLATE_LIBRARY): RuleFile | null {
  const s = conceptSection(lib, templateLib)
  return s && { file: 'README.md', text: s.missing ? `(라이브러리 ${s.missing} 앱의 기본 규칙을 줍니다)\n\n${s.text}` : s.text }
}

/** 그 절의 글. missing = 라이브러리에 제 절이 없어 앱에 든 틀의 절을 준 까닭 */
export function conceptSection(lib: string | undefined, templateLib = TEMPLATE_LIBRARY): { text: string; missing?: string } | null {
  if (!lib) return null
  const r = readRule(lib, 'README.md')
  const own = r && conceptsSection(r.text)
  if (own) return { text: own }
  const base = readRule(templateLib, 'README.md')
  const fallback = base && conceptsSection(base.text)
  return fallback ? { text: fallback, missing: r ? 'README.md에 `## concepts/` 절이 없어' : 'README.md가 없어' } : null
}
