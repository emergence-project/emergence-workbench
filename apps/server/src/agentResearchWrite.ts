/**
 * 프로젝트 대화의 파일 쓰기 도구(Write · Edit · MultiEdit · NotebookEdit) 판정 (12/25 명세 136 바꿀 것 3, 옛 PR 1329에서 옮김).
 * 전에는 이 도구들을 통째로 막았다. 셸 쓰기는 열려 있어 막는 효과가 없었고, 에이전트는 코드를 셸로 써서 오류와 차례가 늘었다.
 * 이제 프로젝트 폴더 안의 코드와 자료에 연다. 닫힌 곳은 그대로다:
 * - 노트 · 기록 · 작업(`workbench/`)은 앱 도구로만 고친다 (예외 하나: 머리말이 깨진 작업 파일의 머리말, taskHeadFix.ts). 원자료(`sources/`)와 보존본(`archive/`)은 고치지 않는다 (projectFolders.ts의 표준 폴더)
 * - git 내부와 폴더 밖은 적힌 글자가 아니라 실제로 써질 자리로 본다 (agentPlaces.ts writePlace: 링크 · 대소문자 · 하위 저장소)
 * - 다른 이름으로도 열리는 파일(하드 링크)은 닫힌 곳의 파일일 수 있어 막는다
 * 격리가 실제로 걸린 대화에만 연다 (명세 136 「확인하지 않은 것」): 격리 밖의 대화 · 읽기 전용 · 계획 승인 전 · 지식 라이브러리는 전처럼 막는다.
 * 중앙 대화는 여기 오기 전에 제 판정이 막는다 (agentPolicy.ts judgeCentral).
 * 판정한 뒤 쓰기 전에 바뀐 링크는 보지 못한다 (writePlace와 같다).
 */
import fs from 'node:fs'
import path from 'node:path'
import { LIBRARY_RID } from '@rw/core'
import { CENTRAL_RID, DEBATE_RID } from '@rw/core/contract/agentChats'
import { realPlace, within, writePlace } from './agentPlaces.js'
import type { PolicyCtx, Verdict } from './agentPolicy.js'
import { lockedDenied, lockedGuides } from './guideLocks.js'
import { t } from './i18n.js'
import { isTaskFile, judgeHeadFix } from './taskHeadFix.js'

/** 쓰기 도구로 고치지 않는 맨 위 폴더: 앱이 맡는 곳(라이브러리의 점 폴더 포함) · 원자료 · 보존본 */
export const CLOSED_TOP = ['workbench', '.workbench', 'sources', 'archive'] as const

/** 견주는 꼴: 맥의 디스크는 대소문자와 풀어 쓴 한글을 가리지 않는다 */
const fold = (s: string) => s.normalize('NFC').toLowerCase()
/** 저장소 기준 경로가 닫힌 폴더 안이면 그 폴더 이름 */
export function closedTop(rel: string): string | undefined {
  const top = fold(rel.split('/')[0] ?? '')
  return CLOSED_TOP.find((d) => d === top)
}

/**
 * 다음 대화나 사용자의 편집기 · 셸이 읽어 실행하는 설정: Claude Code의 셸 격리는 앱이 준 목록(shut)과 따로 이 이름들의 쓰기를 스스로 막는다 (SDK 0.3.291의 목록에서 옮김, SDK가 내보내지 않는다).
 * .claude는 통째로, .agents/skills는 스킬이라 더했다. 깊이를 가리지 않는다. SDK를 올릴 때 목록이 달라졌는지 본다
 */
const CONFIG_FILES = ['.gitconfig', '.gitmodules', '.bashrc', '.bash_profile', '.zshrc', '.zprofile', '.profile', '.ripgreprc', '.mcp.json']
const CONFIG_DIRS = ['.claude', '.vscode', '.idea', '.agents/skills']
export function configPlace(rel: string): boolean {
  const at = `/${fold(rel)}/`
  return CONFIG_DIRS.some((d) => at.includes(`/${d}/`)) || CONFIG_FILES.some((f) => at.endsWith(`/${f}/`))
}

/** 다른 이름으로도 열리는 파일인가 (하드 링크) */
const shared = (file: string): boolean => { const st = fs.lstatSync(file, { throwIfNoEntry: false }); return !!st && !st.isDirectory() && st.nlink > 1 }

const APP_TOOLS = 'Change notes with the workbench MCP note tools (note_info for an empty kind or description), and records, tasks and the journal with their tools. Link concept notes to the project (concepts: of research.yaml) with concept_link. Propose rules and new decisions with guide_propose, and folders: of research.yaml with project_info_propose.'

/** 프로젝트의 대화인가: 중앙 · 토론 · 지식 라이브러리는 파일 쓰기 도구를 받지 않는다 */
export const isProjectChat = (rid: string): boolean => rid !== LIBRARY_RID && rid !== CENTRAL_RID && rid !== DEBATE_RID
/**
 * 이 대화에 파일 쓰기 도구를 여는가: 격리가 실제로 걸린 쓰는 프로젝트 대화 (실행기도 같은 조건으로 도구를 준다, agentRunner.ts).
 * 그 격리가 쓰기를 막는 자리(shut)를 받지 못한 대화에는 열지 않는다: 셸이 쓰지 못하는 자리를 쓰기 도구가 쓰게 두지 않으려면 그 목록이 있어야 한다
 */
export const writesOpen = (ctx: Pick<PolicyCtx, 'rid' | 'write' | 'sandboxed' | 'sandboxUp' | 'shut'>): boolean =>
  isProjectChat(ctx.rid) && ctx.write !== 'read' && !!ctx.sandboxed?.() && !!ctx.sandboxUp?.() && !!ctx.shut?.()

/** 격리의 무늬(* · ** · ? · [..])를 정규식으로. 폴더를 막으면 그 안도 막힌다. 대소문자는 가리지 않는다: 맥의 디스크가 가리지 않아, 격리보다 느슨해지지 않게 */
function shutGlob(glob: string): RegExp {
  let re = ''
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]!, end = c === '[' ? glob.indexOf(']', i + 2) : -1
    if (c === '*' && glob[i + 1] === '*') { const dir = glob[i + 2] === '/'; re += dir ? '(?:.*/)?' : '.*'; i += dir ? 2 : 1 }
    else if (c === '*') re += '[^/]*'
    else if (c === '?') re += '[^/]'
    else if (end > 0) { re += `[${glob.slice(i + 1, end).replace(/^!/, '^').replace(/\\/g, '\\\\')}]`; i = end }
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&')
  }
  return new RegExp(`^${re}(?:/.*)?$`, 'i')
}
/** file(절대 경로)이 격리가 쓰기를 막는 자리(list: sandboxFor의 filesystem.denyWrite) 안인가 */
export const shutAt = (list: readonly string[], file: string): boolean =>
  list.some((d) => within(file, d) || (/[*?[\]]/.test(d) && shutGlob(d.normalize('NFC')).test(file.normalize('NFC'))))

/** 적힌 글자도 실제 자리도 모두 같은 작업 파일 하나인가 */
export const onlyTaskFile = (at: { file: string; all: string[] }): boolean => isTaskFile(at.file) && at.all.every((f) => f === at.file)

/** 프로젝트 · 지식 대화의 파일 쓰기 도구 판정 (agentPolicy.ts judgeTool이 부른다). paths = 도구의 경로 칸 셋, planTool = 계획을 보이는 도구 이름, call = 부른 도구와 입력(작업 파일의 머리말 고치기를 본다) */
export function judgeResearchWrite(ctx: PolicyCtx, paths: string[], planTool: string, call?: { tool: string; input: Record<string, unknown> }): Verdict {
  if (ctx.write === 'read') return { kind: 'deny', reason: t('읽기만 하는 대화라 고치지 않습니다', 'This conversation is read-only'), message: 'This conversation is read-only: do not change files, notes or records. Tell the user what you would change instead.' }
  if (!writesOpen(ctx)) {
    return {
      kind: 'deny',
      reason: t('파일을 바로 고치는 것은 막혀 있습니다. 노트는 앱을 거쳐(수정 검토) 고칩니다', 'Editing files directly is blocked; notes are changed through the app (agent edit review)'),
      message: 'Editing files directly is disabled in this conversation. Change notes with the workbench MCP tool note_edit (note_read first, pass its hash as baseHash). For anything else, tell the user what should change and where.',
    }
  }
  if (ctx.mode === 'plan' && !ctx.planOk) return { kind: 'deny', reason: t('계획을 승인하기 전이라 고치지 않습니다', 'Not changed before the plan is approved'), message: `Plan first: do not change anything yet. When your plan is ready, call ${planTool} with the plan; the user approves it in the app, then you can make the changes.` }
  const typed = paths.find(Boolean) ?? ''
  const at = writePlace(ctx.repo, paths)
  if (!at) {
    return { kind: 'deny', reason: t(`프로젝트 폴더 밖이거나 git 내부라 고치지 않습니다: ${typed}`, `Outside the project folder or inside git's own folder: ${typed}`), message: `${typed || '(no path)'} is outside this conversation's project folder (${ctx.repo}) once links are followed, or inside a .git folder. Write code and data only inside the project folder, and never git's own files. Do not try another path to the same place.` }
  }
  const rel = at.file, file = path.join(ctx.repo, rel)
  const locked = lockedGuides(ctx.repo).find((f) => at.all.some((x) => shutAt([f], path.join(ctx.repo, x))))
  if (locked) return lockedDenied(ctx.repo, locked)
  const top = at.all.map(closedTop).find(Boolean)
  // 머리말 오류로 읽기 전용이 된 작업 파일만, 머리말만 고치는 Edit에 연다 (2027-01-02, taskHeadFix.ts). 링크나 다른 이름을 거친 것은 전처럼 막는다.
  // 카드는 띄우지 않는다: 커밋에 없는 글이면 쓰기 전에 사본이 남는다 (agentWriteCopies.ts). 아래의 나머지 검사는 그대로 받는다
  const head = call && onlyTaskFile(at) ? judgeHeadFix(file, rel, call.tool, call.input) : 'valid'
  if (head && head !== 'valid') {
    return { kind: 'deny', reason: t(`작업 파일의 머리말을 고치지 않았습니다: ${rel} (${head.reason})`, `Task file front matter not changed: ${rel} (${head.reason})`), message: `Not written: ${rel} is a task file with front matter errors. You may repair only its front matter, and this edit was refused: ${head.message} Do not write it with a shell command instead.` }
  }
  if (top && head) {
    return { kind: 'deny', reason: t(`노트 · 앱이 맡는 곳 · 원자료는 바로 고치지 않습니다: ${rel}`, `Notes, app-kept places and raw data are not edited directly: ${rel}`), message: `Not written: ${rel} is under ${top}/. ${top === 'sources' || top === 'archive' ? 'Raw data and archived copies are never changed; write a new file elsewhere in the project folder.' : APP_TOOLS} Do not write it with a shell command or through a link instead.` }
  }
  if (at.all.some(configPlace)) {
    return { kind: 'deny', reason: t(`다음 대화나 편집기가 실행하는 설정이라 고치지 않습니다: ${rel}`, `Not edited: a setting that later conversations or an editor run: ${rel}`), message: `Not written: ${rel} is a setting that later conversations, an editor or a shell run, and the sandbox keeps it read-only for the shell too. Tell the user what should change there and continue without it.` }
  }
  if (shared(file)) {
    return { kind: 'deny', reason: t(`다른 이름으로도 열리는 파일이라 고치지 않습니다: ${rel}`, `Not edited: the file also opens under another name: ${rel}`), message: `Not written: ${rel} is a hard link, so the same file may also be a note or raw data. Tell the user, or write a new file.` }
  }
  // 셸이 쓰지 못하는 자리는 여기서도 고치지 못한다. 목록은 이 대화에 실제로 건 격리의 것이다 (agentSandbox.ts sandboxFor: 벽의 읽는 폴더 · git의 훅 폴더 · git이 프로그램을 읽는 자리).
  // 벽(ctx.wall)의 목록을 따로 보지 않는다: 벽이 없는 대화에서도 격리는 훅 폴더를 막는다 (12/25 검토)
  const shut = ctx.shut?.() ?? []
  if ([...at.all.map((f) => path.join(ctx.repo, f)), realPlace(file) ?? file].some((f) => shutAt(shut, f))) {
    return { kind: 'deny', reason: t(`이 대화가 쓰지 못하는 자리입니다: ${rel}`, `This conversation cannot write there: ${rel}`), message: `Not written: ${rel} is in a place this conversation's sandbox keeps read-only. Continue without it, or tell the user what you need.` }
  }
  const by = at.all.map((f) => ctx.claimedBy(f)).find(Boolean)
  if (by) {
    return { kind: 'deny', reason: t(`다른 대화(「${by}」)가 고치는 중인 파일입니다: ${rel}`, `Another conversation ("${by}") is changing ${rel}`), message: `Another conversation ("${by}") is changing ${rel} right now. Do not change it; write your own file, or finish what you can and tell the user.` }
  }
  if (ctx.mode === 'ask') return { kind: 'ask', summary: t(`파일 고치기: ${rel}`, `Edit file: ${rel}`), key: `edit:${rel}`, label: t(`파일 고치기 · ${rel}`, `Edit file · ${rel}`), claim: rel }
  return { kind: 'allow', claim: rel }
}
