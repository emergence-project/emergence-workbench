import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { frontMatter } from '@rw/core'
import { deletePaths } from './restorableDelete'
import type { AskTarget } from '@rw/core/contract/agentChatsItems'

/**
 * 무거운 카드가 지울 것을 사실로 (12/25 할 일 99, 12/15 사용자 「긴 명령 대신 파일 이름과 역할」): 파일 이름 · 경로 · 폴더 안 파일 수 · 노트 제목.
 * 이 목록이 있으면 카드는 문장 대신 「n개 삭제」 버튼 한 번으로 허락한다(12/25 사용자 결정). 그래서 지우는 것을 빠짐없이 보일 수 있을 때만 만든다:
 * 줄 읽기는 묻지 않고 지우기(restorableDelete.ts deletePaths)와 같다(rm · git rm 만, 글자 그대로의 경로, 상대 경로는 `cd /절대 &&`로 시작할 때만,
 * 링크를 거치지 않음, .git 밖, 20개까지). 거기에 더해 낱말마다 디스크에 있어야 하고, 대상이 링크가 아니어야 한다. 하나라도 아니면 빈 목록(= 문장을 받음)이다
 */
const MAX_COUNT = 1000
export function heavyFacts(cmd: string, repo: string): AskTarget[] {
  const found = deletePaths(cmd, repo)
  if (!found) return []
  const out: AskTarget[] = []
  for (const { abs, rel } of found) {
    const fact = factOf(abs, rel)
    if (!fact || fact === 'link') return [] // 없는 낱말은 셸 · git이 다르게 읽는 것(git rm :/ 등)이거나 그사이 생길 수 있다 (12/25 검토 2)
    out.push(fact)
  }
  return out
}

/** 버튼으로 허락한 뒤 실행 직전: 지울 것이 카드를 띄운 때와 달라졌는가 (그사이 폴더에 파일이 생기는 등, 12/25 검토 6) */
export function heavyChanged(shown: readonly AskTarget[], input: Record<string, unknown>, repo: string): boolean {
  const now = typeof input.command === 'string' ? heavyFacts(input.command, repo) : []
  return JSON.stringify(now) !== JSON.stringify(shown)
}

/** 지울 것 하나. 링크는 'link'(「rm -rf 링크/」는 링크 너머를 지운다) */
function factOf(abs: string, rel: string): AskTarget | 'link' | undefined {
  let st: fs.Stats
  try { st = fs.lstatSync(abs) } catch { return undefined }
  if (st.isSymbolicLink()) return 'link'
  if (st.isDirectory()) return { path: rel, dir: true, files: countFiles(abs) }
  const title = /\.md$/i.test(rel) && st.isFile() && st.size < 1_000_000 ? noteTitle(abs) : undefined
  return { path: rel, ...(title && { title }) }
}

/** 폴더 안 파일 수 (링크는 따라가지 않는다, MAX_COUNT에서 멈춘다) */
function countFiles(dir: string): number {
  let n = 0
  const stack = [dir]
  while (stack.length && n < MAX_COUNT) {
    let ents: fs.Dirent[]
    try { ents = fs.readdirSync(stack.pop()!, { withFileTypes: true }) } catch { continue }
    for (const e of ents) {
      if (e.isDirectory()) stack.push(path.join(e.parentPath, e.name))
      else if (++n >= MAX_COUNT) break
    }
  }
  return n
}

/** 머리말의 title, 없으면 첫 # 제목 */
function noteTitle(file: string): string | undefined {
  let text: string
  try { text = fs.readFileSync(file, 'utf8') } catch { return undefined }
  const fm = frontMatter(text)
  if (fm) {
    try {
      const y: unknown = YAML.parse(fm.yaml)
      const title = y && typeof y === 'object' && 'title' in y ? y.title : undefined
      if (typeof title === 'string' && title.trim()) return title.trim().slice(0, 300)
    } catch { /* 머리말이 깨졌으면 본문의 제목을 본다 */ }
  }
  const h = /^#\s+(.+)$/m.exec(fm ? fm.body : text)
  return h ? h[1]!.trim().slice(0, 300) : undefined
}

/**
 * 에이전트가 적은 명령 설명 (Claude Bash 의 description): 모든 허락 카드가 「에이전트의 설명」으로 보인다 (12/23 시안 permit-one-press).
 * Bash 만: 다른 도구(보내는 MCP 등)의 description 칸은 보낼 글이지 명령 설명이 아니다. 없으면 빈 객체
 */
export function toldOf(tool: string, input: Record<string, unknown>): { told?: string } {
  const told = tool === 'Bash' && typeof input.description === 'string' ? visibleText(input.description).slice(0, 400) : ''
  return told ? { told } : {}
}

/**
 * 보이는 글자만 남긴 한 줄 (12/25 검토 4): 보이지 않는 서식 글자(폭 없는 글자 · 방향 바꾸는 글자 · BOM, 유니코드 Cf)와
 * 한글 채움 글자를 지우고, 줄바꿈 · 제어 글자 · 모든 공백(U+3000 포함)은 공백 하나로 줄인다. 보이는 글자가 없으면 빈 글
 */
export function visibleText(s: string): string {
  return s.replace(/[\p{Cf}\u115F\u1160\u3164\uFFA0\u2800]/gu, '').replace(/[\p{Cc}\p{Z}\s]+/gu, ' ').trim()
}

/** 무거운 카드에 덧붙여 보일 것: 지울 것의 사실과 에이전트가 적은 명령 설명. 없으면 빈 객체 */
export function heavyShown(tool: string, input: Record<string, unknown>, repo: string): { targets?: AskTarget[]; told?: string } {
  // Bash 만: 다른 도구(보내는 MCP 등)의 command 칸은 셸 명령이 아니다 (12/25 검토 5)
  const targets = tool === 'Bash' && typeof input.command === 'string' ? heavyFacts(input.command, repo) : []
  return { ...(targets.length && { targets }), ...toldOf(tool, input) }
}
