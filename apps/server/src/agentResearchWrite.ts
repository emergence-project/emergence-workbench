/**
 * 연구 대화의 파일 쓰기 도구(Write · Edit · MultiEdit · NotebookEdit) 판정 (12/15 하네스 1단계, 설계 「연구 에이전트 하네스 설계」 구현 순서 1).
 * 전에는 연구 대화에서 이 도구들을 통째로 막았다: 셸 쓰기는 열려 있어 막는 효과는 없고, 에이전트가 코드를 heredoc · sed 로 써서 오류와 차례가 늘었다.
 * 이제 작업 폴더(저장소) 안의 코드 · 스크립트 · 자료는 쓰고, 노트와 앱이 맡는 곳은 지금처럼 막는다 (노트는 edit_note 로 수정 검토를 거친다).
 * Claude · Codex · Gemini 모두 이 판정 하나를 거친다 (12/15 사용자 원칙 「모델에 관계없이 같은 규칙」: ACP 의 edit 허락 요청도 Write · Edit 로 바뀌어 여기 온다).
 * 경로는 링크를 따라간 실제 자리로 본다 (저장소 안의 링크가 밖을 가리키면 밖으로). 셸로 쓰는 것은 여기 걸리지 않는다 (격리가 작업 폴더 밖을 막는다)
 */
import os from 'node:os'
import path from 'node:path'
import { LIBRARY_RID } from '@rw/core'
import { realPlace } from './agentPlaces.js'
import { isInside } from './fsutil.js'
import { t } from './i18n.js'
import { pathOf, PLAN_TOOL, posix, type PolicyCtx, type Verdict } from './agentPolicy.js'

/** 직접 쓰지 않는 저장소 맨 위 폴더: 앱이 읽고 쓰는 곳 · 원자료 · 보존본 · git */
export const RESEARCH_WRITE_DENIED_DIRS = ['workbench', 'sources', 'archive', '.git'] as const
/** 노트 본문 파일 (noteMeta.ts 가 노트로 보는 이름): 어느 폴더에 있든 edit_note 로만 */
const NOTE_FILES = new Set(['note.md', 'main.tex'])

/** 연구 대화가 이 파일을 직접 써도 되는 자리인지. 저장소 안 상대 경로(posix)를 받는다. 막으면 까닭(영어) */
export function researchWriteBlocked(rel: string): string | undefined {
  const top = rel.split('/')[0]!
  if ((RESEARCH_WRITE_DENIED_DIRS as readonly string[]).includes(top)) return `${top}/ is maintained by the app (notes, records, tasks) or kept as source material`
  if (NOTE_FILES.has(path.posix.basename(rel))) return `${path.posix.basename(rel)} is a note body`
  return undefined
}

const NOTE_HINT = 'Change notes with the workbench MCP tool edit_note (read_note first, pass its hash as baseHash); records with add_record / answer_record.'

/** 연구 · 지식 대화의 파일 쓰기 도구 판정 (agentPolicy judgeTool 이 부른다) */
export function judgeResearchWrite(ctx: PolicyCtx, input: Record<string, unknown>): Verdict {
  if (ctx.write === 'read') return { kind: 'deny', reason: t('읽기만 하는 대화라 고치지 않습니다', 'This conversation is read-only'), message: 'This conversation is read-only: do not change files, notes or records. Tell the user what you would change instead.' }
  if (ctx.mode === 'plan' && !ctx.planOk) return { kind: 'deny', reason: t('계획을 승인하기 전이라 고치지 않습니다', 'Not changed before the plan is approved'), message: `Plan first: do not change anything yet. When your plan is ready, call ${PLAN_TOOL} with the plan; the user approves it in the app, then you can make the changes.` }
  // 지식 라이브러리의 대화: 개념노트는 edit_concept 로만. 라이브러리에는 계산할 코드가 없어 전처럼 막는다
  if (ctx.rid === LIBRARY_RID) return { kind: 'deny', reason: t('지식 라이브러리는 앱을 거쳐 고칩니다', 'The knowledge library is changed through the app'), message: 'Do not write files in the knowledge library directly. Change concept notes with the workbench MCP tool edit_concept; for anything else, tell the user what should change.' }
  const p = pathOf(input).replace(/^~(?=\/|$)/, os.homedir())
  const repo = realPlace(path.resolve(ctx.repo)) ?? path.resolve(ctx.repo)
  const abs = p ? realPlace(path.resolve(ctx.repo, p)) : null
  const rel = abs && isInside(repo, abs) && abs !== repo ? posix(path.relative(repo, abs)) : ''
  if (!rel) {
    return { kind: 'deny', reason: t(`작업 폴더 밖이라 쓰지 않습니다: ${p}`, `Outside the work folder: ${p}`), message: `${p || '(no path)'} is outside this conversation's work folder (${ctx.repo}). Write code, scripts and data only inside it (follow the project's rules for where code and data go).` }
  }
  const why = researchWriteBlocked(rel)
  if (why) {
    return { kind: 'deny', reason: t(`노트와 앱이 맡는 곳은 직접 쓰지 않습니다: ${rel}`, `Notes and app-maintained places are not written directly: ${rel}`), message: `Not written: ${why} (${rel}). ${NOTE_HINT} For anything else there, tell the user what should change.` }
  }
  const by = ctx.claimedBy(rel)
  if (by) {
    return { kind: 'deny', reason: t(`다른 대화(「${by}」)가 고치는 중인 파일입니다: ${rel}`, `Another conversation ("${by}") is changing ${rel}`), message: `Another conversation ("${by}") is changing ${rel} right now. Do not change it; write your own file, or finish what you can and tell the user.` }
  }
  if (ctx.mode === 'ask') return { kind: 'ask', summary: t(`파일 고치기: ${rel}`, `Edit file: ${rel}`), key: `edit:${rel}`, label: t(`파일 고치기 · ${rel}`, `Edit file · ${rel}`), claim: rel }
  return { kind: 'allow', claim: rel }
}
