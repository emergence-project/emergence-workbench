import { spawn, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { applyNoteFixes, isAgentMemo, parseNoteFixes } from '@rw/core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { commentSourceFile, commentsFile, guardBody, isAgentKind, unguardBody, parseComments, readComments, type CommentFile } from './comments.js'
import { answerHead, type CommentState } from './commentFormat.js'
import { USER_ANSWER_BY, type CommentEntry } from '@rw/core/contract/comments'
import { hashOf, writeAtomic } from './fsutil.js'
import { ConflictError, WorkbenchError } from './workbench.js'
import { t } from './i18n.js'
import { fixMarkRule } from './recordFix.js'
import type { RuleFile } from './agentRules.js'
import { apiRunner, readAiKey } from './aiKey.js'
import { loginNotice } from './claudeLogin.js'

/**
 * PDF를 읽으며 남긴 질문에 맥의 Claude Code(`claude -p`)가 답한다 (2026-10-01 결정: 논문 Q&A는 맥의 claude -p).
 * 답은 질문 아래에 `### 답 · claude · 날짜 시각`으로 덧붙이고 `- 상태: 답함`을 단다 (comments.ts의 형식).
 * Claude는 읽기 도구만 쓴다: 저장소 파일을 고치지 않는다.
 * 저장소 규칙은 프롬프트로 준다 (--setting-sources user라 CLAUDE.md를 읽지 않으므로).
 */

/** 질문 하나를 Claude에게 넘기고 답 글을 받는다. 테스트에서는 가짜로 바꾼다 */
/** file: 질문이 가리키는 파일의 절대 경로. claude 명령은 Read로 스스로 읽고, API 키로 답할 때(aiKey.ts)는 요청에 붙인다 */
export type AskRunner = (job: { cwd: string; prompt: string; file?: string }) => Promise<string>

const ASK_TIMEOUT_MS = 6 * 60_000
const READ_ONLY_TOOLS = 'Read,Glob,Grep'
const MAX_RULE_BYTES = 32 * 1024

/** PATH의 폴더들. 윈도우는 이름이 Path이고 구분자가 ; 다 (11/8 점검: : 로 이어 붙여 윈도우에서 아무것도 못 찾았다) */
export const pathDirs = (env: NodeJS.ProcessEnv = process.env): string[] => (env.PATH ?? env.Path ?? '').split(path.delimiter).filter(Boolean)

/** env의 PATH를 이 폴더들로 바꾼다. 대소문자만 다른 Path는 지워 둘이 함께 넘어가지 않게 한다 */
export function withPath(env: NodeJS.ProcessEnv, dirs: string[]): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {}
  for (const [k, v] of Object.entries(env)) if (k.toLowerCase() !== 'path') out[k] = v
  out.PATH = [...new Set(dirs.filter(Boolean))].join(path.delimiter)
  return out
}

/** 서비스(launchd)나 창에서 켠 앱은 PATH가 짧아 claude를 못 찾으므로 흔한 설치 위치를 더한다 (윈도우: 설치 프로그램의 .local\bin, npm 전역) */
/** 기본 계정의 폴더 (claudeAccounts.ts가 건다): 이 컴퓨터 계정이 아니면 CLAUDE_CONFIG_DIR로 넘긴다 */
let baseDir: () => string | undefined = () => undefined
export function setClaudeBaseDir(f: () => string | undefined): void { baseDir = f }

export function claudeEnv(platform: NodeJS.Platform = process.platform): NodeJS.ProcessEnv {
  const base = baseDir()
  if (base) return { ...claudeEnvOf(platform), CLAUDE_CONFIG_DIR: base }
  return claudeEnvOf(platform)
}

function claudeEnvOf(platform: NodeJS.Platform): NodeJS.ProcessEnv {
  const home = os.homedir()
  const extra = platform === 'win32'
    ? [path.join(home, '.local', 'bin'), ...(process.env.APPDATA ? [path.join(process.env.APPDATA, 'npm')] : [])]
    : [path.join(home, '.local/bin'), path.join(home, '.claude/local'), '/opt/homebrew/bin', '/usr/local/bin']
  return withPath(process.env, [...pathDirs(), ...extra])
}

/**
 * 에이전트 대화(Agent SDK)가 띄울 Claude Code 실행 파일. undefined면 SDK가 자기 플랫폼 패키지의 것을 쓴다.
 * 내려받은 앱(scripts/bundle-app.mjs)에는 그 패키지(200MB 남짓)가 없으므로 이 컴퓨터에 깐 claude를 찾는다. RW_CLAUDE_BIN이 먼저.
 */
export function claudeExecutable(resolve: (id: string) => string = createRequire(import.meta.url).resolve, versionOf: (bin: string) => string | undefined = claudeVersion): string | undefined {
  if (process.env.RW_CLAUDE_BIN) return process.env.RW_CLAUDE_BIN
  // 윈도우는 claude.exe만 (npm이 까는 claude.cmd는 Agent SDK가 띄우지 못한다)
  const name = process.platform === 'win32' ? 'claude.exe' : 'claude'
  const own = pathDirs(claudeEnv()).map((d) => path.join(d, name)).find((p) => { try { fs.accessSync(p, fs.constants.X_OK); return fs.statSync(p).isFile() } catch { return false } })
  try { resolve(`@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/package.json`) } catch { return own /* 묶은 앱 */ }
  // SDK에 든 것보다 이 컴퓨터에 깐 claude가 새것이면 그것을 쓴다 (11/19 피드백 22:17: Claude Code는 스스로 업데이트되므로
  // 새 모델 · 스킬이 앱의 SDK 버전을 올리기 전에도 모델 고르기와 명령 메뉴에 바로 보이게)
  return own && isNewer(versionOf(own), bundledClaudeVersion(resolve)) ? own : undefined
}

/** "2.1.328 (Claude Code)"처럼 버전이 든 글의 숫자 셋. a가 b보다 새것인가 (b를 모르면 아니다) */
export function isNewer(a?: string, b?: string): boolean {
  const n = (s?: string) => s?.match(/(\d+)\.(\d+)\.(\d+)/)?.slice(1).map(Number)
  const x = n(a), y = n(b)
  if (!x || !y) return false
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i]! > y[i]!
  return false
}

/** Agent SDK에 든 Claude Code의 버전 (SDK package.json의 claudeCodeVersion) */
export function bundledClaudeVersion(resolve: (id: string) => string = createRequire(import.meta.url).resolve): string | undefined {
  try {
    const pkg: unknown = JSON.parse(fs.readFileSync(path.join(path.dirname(resolve('@anthropic-ai/claude-agent-sdk')), 'package.json'), 'utf8'))
    return pkg && typeof pkg === 'object' && 'claudeCodeVersion' in pkg && typeof pkg.claudeCodeVersion === 'string' ? pkg.claudeCodeVersion : undefined
  } catch { return undefined }
}

/** 깐 claude의 버전 (claude --version). 스스로 업데이트되므로 10분만 기억한다 */
const versions = new Map<string, { at: number; v?: string }>()
/** 앱이 Claude Code를 업데이트할 때마다 하나 는다: 기억해 둔 모델 목록을 버릴 때를 안다 (claudeUpdate.ts) */
let revision = 0
export const claudeRevision = (): number => revision
export function forgetClaudeVersion(): void { versions.clear(); revision++ }
function claudeVersion(bin: string): string | undefined {
  const got = versions.get(bin)
  if (got && Date.now() - got.at < 10 * 60_000) return got.v
  const r = spawnSync(bin, ['--version'], { encoding: 'utf8', timeout: 5000, env: claudeEnv() })
  const v = r.status === 0 ? r.stdout.trim() : undefined
  versions.set(bin, { at: Date.now(), v })
  return v
}

/** 대화가 지금 쓰는 Claude Code의 버전 (깐 것이 새것이면 그것, 아니면 앱에 든 것). 모르면 없음 */
export function claudeInUse(): string | undefined {
  const bin = claudeExecutable()
  return (bin ? claudeVersion(bin) : bundledClaudeVersion())?.split(' ')[0]
}

/** 격리의 벽(명세 138)이 필요한 Claude Code: 이보다 옛것은 대화마다 따로 둔 임시 폴더(CLAUDE_CODE_TMPDIR)에서 명령을 제대로 돌리지 못한다 (CHANGELOG 2.1.281) */
export const WALL_CLAUDE = '2.1.281'
/** 이 컴퓨터에 깐 claude를 쓰는데 그것이 벽에 필요한 것보다 옛것이면 그 버전. SDK에 든 것이거나 버전을 모르면 없음 */
export function claudeTooOld(bin = claudeExecutable(), versionOf: (bin: string) => string | undefined = claudeVersion): string | undefined {
  const v = bin && versionOf(bin)
  return v && isNewer(WALL_CLAUDE, v) ? v.split(' ')[0] : undefined
}

/** Claude Code를 쓸 수 있나: 저장소에서 돌면 Agent SDK에 든 것, 묶은 앱이면 이 컴퓨터에 깐 claude */
export function claudeInstalled(resolve: (id: string) => string = createRequire(import.meta.url).resolve): boolean {
  if (process.env.RW_CLAUDE_BIN) return true
  try { resolve(`@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/package.json`); return true } catch { return !!claudeExecutable(resolve) }
}

/**
 * cwd는 받은(clone) 저장소일 수 있다. -p는 폴더를 믿을지 묻지 않으므로, 그 저장소의 .claude/settings.json(훅: 셸 명령)과
 * .mcp.json(MCP 서버)을 읽지 않게 사용자 설정만 쓰고 MCP 설정은 모두 건너뛴다.
 */
export const claudeArgs = ['-p', '--output-format', 'text', '--setting-sources', 'user', '--strict-mcp-config']

function runnerWith(args: string[]): AskRunner {
  return ({ cwd, prompt }) => new Promise((resolve, reject) => {
    const bin = process.env.RW_CLAUDE_BIN ?? 'claude'
    const p = spawn(bin, [...claudeArgs, ...args], { cwd, env: claudeEnv(), stdio: ['pipe', 'pipe', 'pipe'] })
    let out = ''
    let err = ''
    const timer = setTimeout(() => { p.kill('SIGTERM'); reject(new WorkbenchError(504, t(`Claude가 ${ASK_TIMEOUT_MS / 60_000}분 안에 답하지 못했습니다`, `Claude did not answer within ${ASK_TIMEOUT_MS / 60_000} minutes`))) }, ASK_TIMEOUT_MS)
    p.stdout.on('data', (d: Buffer) => { out += d.toString() })
    p.stderr.on('data', (d: Buffer) => { err += d.toString() })
    p.on('error', (e: NodeJS.ErrnoException) => {
      clearTimeout(timer)
      reject(e.code === 'ENOENT'
        ? new WorkbenchError(503, t('이 컴퓨터에서 claude 명령을 찾지 못했습니다. Claude Code를 설치하고 로그인해 주세요', 'The claude command was not found on this computer. Install Claude Code and sign in'))
        : new WorkbenchError(500, t(`claude를 실행하지 못했습니다: ${e.message}`, `Could not run claude: ${e.message}`)))
    })
    p.on('close', (code) => {
      clearTimeout(timer)
      if (code === 0 && out.trim()) return resolve(out.trim())
      // claude -p는 로그인 오류를 표준 출력에 적기도 한다
      const expired = loginNotice(`${err}\n${out}`.trim(), claudeEnv().CLAUDE_CONFIG_DIR)
      if (expired) return reject(new WorkbenchError(401, expired))
      reject(new WorkbenchError(502, t(`Claude가 답하지 못했습니다${err.trim() ? `: ${err.trim().slice(0, 300)}` : ` (종료 코드 ${code})`}`, `Claude could not answer${err.trim() ? `: ${err.trim().slice(0, 300)}` : ` (exit code ${code})`}`)))
    })
    p.stdin.on('error', () => {}) // 입력을 다 읽기 전에 끝나면 EPIPE: 결과는 close에서 판단한다 (codexCli.ts와 같음)
    p.stdin.end(prompt)
  })
}

// --tools limits which tools exist at all (the prompt carries untrusted PDF and note text);
// --allowedTools only approves them automatically, so user or project allow rules could otherwise add Edit or Bash.
export const claudeRunner = runnerWith(['--tools', READ_ONLY_TOOLS, '--allowedTools', READ_ONLY_TOOLS])

/** 질문에 답할 것: 설정 › 에이전트에 API 키가 있으면 그 AI(aiKey.ts), 없으면 이 컴퓨터의 claude 명령 */
/** 답 머리에 적을 이름: API 키의 AI(claude · gemini), 없으면 claude */
export const answeredBy = (configDir: string): string => readAiKey(configDir)?.provider ?? 'claude'

export function questionRunner(configDir: string): AskRunner {
  const k = readAiKey(configDir)
  return k ? apiRunner(k, fetch, configDir) : claudeRunner
}
export const claudeClassifierRunner = runnerWith(['--model', 'haiku', '--tools', ''])

export interface AskContext {
  /** 연구 저장소 (claude가 도는 폴더) */
  repo: string
  /** 질문이 가리키는 파일의 저장소 기준 경로 (찾았으면) */
  file?: string
  /** 연구 저장소의 AGENTS.md · CLAUDE.md */
  rules?: RuleFile[]
}

function rulesPrompt(rules: RuleFile[] | undefined): string[] {
  if (!rules?.length) return []
  const lines = [t('이 연구 저장소의 규칙 (AGENTS.md · CLAUDE.md). 답할 때 기호·용어·근거·지어내지 않기 같은 규칙을 따른다. 파일을 고치지 말라는 아래 지침이 이 규칙보다 앞선다.', 'Rules of this research repository (AGENTS.md · CLAUDE.md). Follow its rules on notation, terminology, evidence and not inventing content when answering. The instructions below not to edit files take precedence over these rules.')]
  let remaining = MAX_RULE_BYTES
  for (const rule of rules) {
    const bytes = Buffer.from(rule.text, 'utf8')
    let end = Math.min(bytes.length, remaining)
    // Keep the combined rule bodies within the UTF-8 byte budget without splitting a character.
    while (end > 0 && end < bytes.length && (bytes[end]! & 0xc0) === 0x80) end--
    lines.push(`--- ${rule.file} ---`, bytes.subarray(0, end).toString('utf8'))
    if (rule.truncated || end < bytes.length) lines.push(t(`(잘림: ${rule.file})`, `(Truncated: ${rule.file})`))
    remaining -= end
    if (end < bytes.length) break
  }
  return [...lines, '']
}

/** 노트 기록 파일과 논문 코멘트 파일 둘 다 (하이라이트는 보지 않는다) */
export function askPrompt(f: Omit<CommentFile, 'highlights'>, id: string, ctx: AskContext): string {
  const q = f.comments.find((c) => c.id === id)!
  return [
    f.target.startsWith('paper-') || f.target.startsWith('manuscript')
      ? t('연구자가 연구 작업대 앱에서 PDF를 읽다가 남긴 질문에 답해 주세요.', 'Answer a question a researcher left while reading a PDF in the Emergence Workbench app.')
      : t('연구자가 연구 작업대 앱에서 자기 노트를 읽다가 남긴 질문이나 부탁(검산, 정리, 반례 찾기 등)에 답해 주세요.', 'Answer a question or request (checking a calculation, tidying up, finding a counterexample, etc.) a researcher left while reading their own note in the Emergence Workbench app.'),
    '',
    t(`- 대상: ${f.title}`, `- Target: ${f.title}`),
    ctx.file ? t(`- 파일: ${ctx.file} (이 폴더 기준)`, `- File: ${ctx.file} (relative to this folder)`) : f.source ? t(`- 원래 파일 이름: ${f.source} (이 폴더 안에서 찾아 주세요)`, `- Original file name: ${f.source} (find it inside this folder)`) : null,
    q.page ? t(`- 위치: ${q.page}쪽`, `- Location: page ${q.page}`) : null,
    q.quote ? t(`- 고른 글: "${q.quote}"`, `- Selected text: "${q.quote}"`) : null,
    q.answers.length ? t(`- 앞서 주고받은 글 (사용자 = 연구자가 이어 쓴 것. 마지막 글에 답합니다):\n${q.answers.map((a) => `  ${a.by}: ${a.body.replace(/\n/g, '\n  ')}`).join('\n')}`, `- Earlier messages (사용자 = the researcher's follow-up; answer the last one):\n${q.answers.map((a) => `  ${a.by}: ${a.body.replace(/\n/g, '\n  ')}`).join('\n')}`) : null,
    '',
    ...rulesPrompt(ctx.rules),
    q.kind === '지시' ? t('지시 (연구자가 해 달라고 남긴 일):', 'Instruction (work the researcher asked for):') : t('질문:', 'Question:'),
    q.body || t('(고른 글을 설명해 주세요)', '(Explain the selected text)'),
    '',
    t('지침:', 'Instructions:'),
    ...(q.kind === '지시'
      ? [t('- 지시는 해 달라는 일입니다. 할 수 있는 만큼 하고, 한 일과 결과를 첫 줄부터 적습니다. 파일을 직접 고칠 수는 없으니, 노트를 고치는 일이면 아래 고침 블록으로 적고, 노트 밖(코드 · 다른 파일)을 고쳐야 하면 무엇을 어떻게 바꿀지 적습니다. 완료 조건과 보고가 필요한 큰 일이면 하지 말고 맡긴 일로 옮기자고 적습니다.', '- An instruction is work to do. Do as much as you can and write what you did and the result from the first line. You cannot edit files directly: to change a note, write fix blocks as below; for changes outside the note (code, other files), write what to change and how. If it is a large job that needs a done condition and a report, do not start it; suggest making it a delegated task.')]
      : []),
    t('- 그 파일을 Read로 읽고(가리킨 쪽·고른 글 근처부터) 근거를 찾아 한국어로 답합니다. 기호와 용어는 그 파일을 따릅니다.', '- Read that file with Read (starting near the page or selected text), find the grounds and answer in English. Follow the file\'s notation and terms.'),
    t('- 검산을 부탁하면 식을 한 줄씩 따라가며 맞는지 보고, 틀리면 어디서 왜 틀렸는지와 고친 식을 적습니다.', '- When asked to check a calculation, follow the equations line by line; if something is wrong, say where and why, and give the corrected equation.'),
    ...(canFix(f.target)
      ? [t('- 고칠 글을 제안할 때는(고쳐 달라는 부탁이면 반드시) 노트 원문에서 바꿀 부분을 ```before 블록에 그대로, 바꾼 글을 바로 뒤 ```after 블록에 적습니다. before는 파일의 글과 글자·줄바꿈 하나까지 같아야 하고, 노트 안에 한 곳만 있도록 충분히 길게 고릅니다. 고칠 곳이 여럿이면 쌍을 여럿 둡니다. 연구자가 "노트에 적용"을 누르면 앱이 바꿉니다. 블록 앞에 무엇을 왜 바꾸는지 한두 줄 적습니다.', '- When you suggest a change (always, if asked to fix something), put the part of the note source to replace verbatim in a ```before block, and the new text right after in an ```after block. before must match the file text exactly, down to each character and line break, and be long enough to occur only once in the note. For several changes, use several pairs. When the researcher presses "Apply to note", the app makes the change. Before the blocks, write a line or two on what you change and why.')]
      : [t('- 고칠 글을 제안할 때는 바꿀 부분과 바꾼 글을 그대로 보여 줍니다(연구자가 직접 옮깁니다).', '- When you suggest a change, show the part to replace and the new text verbatim (the researcher copies it over).')]),
    t('- 근거가 된 쪽·식·절 번호를 밝히고, 논문에 없는 추론은 추론이라고 표시합니다. 모르면 모른다고 합니다.', '- Cite the page, equation and section numbers you rely on, and mark reasoning that is not in the paper as your own inference. If you do not know, say so.'),
    t('- 짧은 문단과 - 목록으로 씁니다(제목 줄은 쓰지 않음). 수식은 $…$로 씁니다. 파일은 고치지 않습니다. 답 글만 출력합니다.', '- Write short paragraphs and - lists (no heading lines). Write math as $…$. Do not edit files. Output only the answer text.'),
  ].filter((l) => l !== null).join('\n')
}

/**
 * 기록의 질문 · 지시가 연 에이전트 대화의 첫 지시 (10/28 시안 QHNCb6oYYUN4FtFLkqh2bJ). 기록에는 결과만 남고 풀어 쓴 대화는 에이전트 탭에 있으므로,
 * 마지막 글을 앱이 기록의 답으로 옮긴다는 것과 그 글의 모양(결론 몇 줄)을 알린다. 지시의 노트 고침은 note_edit로 해서 수정 검토로 간다.
 */
export function recordChatPrompt(f: Omit<CommentFile, 'highlights'>, id: string, file?: string): string {
  const q = f.comments.find((c) => c.id === id)!
  return [
    q.kind === '지시'
      ? t('연구자가 기록에 남긴 지시입니다. 할 수 있는 만큼 해 주세요.', 'An instruction the researcher left in the records. Do as much of it as you can.')
      : isAgentMemo(q) ? t('에이전트가 남긴 메모에 연구자가 글을 달았습니다. 메모를 쓴 대화는 찾지 못했습니다. 아래 메모를 읽고 연구자의 마지막 글에 답해 주세요.', 'The researcher wrote under a memo an agent left. The conversation that wrote the memo was not found. Read the memo below and answer the researcher\'s last message.')
      : t('연구자가 기록에 남긴 질문입니다. 답해 주세요.', 'A question the researcher left in the records. Please answer it.'),
    '',
    t(`- 대상: ${f.title} (기록 ${f.target} · ${id})`, `- Target: ${f.title} (record ${f.target} · ${id})`),
    file ? t(`- 파일: ${file}`, `- File: ${file}`) : f.source ? t(`- 원래 파일 이름: ${f.source} (저장소 안에서 찾아 주세요)`, `- Original file name: ${f.source} (find it in the repository)`) : null,
    q.page ? t(`- 위치: ${q.page}쪽`, `- Location: page ${q.page}`) : null,
    q.quote ? t(`- 고른 글: "${q.quote}"`, `- Selected text: "${q.quote}"`) : null,
    q.answers.length ? t(`- 앞서 주고받은 글:\n${q.answers.map((a) => `  ${a.by}: ${a.body.replace(/\n/g, '\n  ')}`).join('\n')}`, `- Earlier messages:\n${q.answers.map((a) => `  ${a.by}: ${a.body.replace(/\n/g, '\n  ')}`).join('\n')}`) : null,
    '',
    q.body || t('(고른 글을 설명해 주세요)', '(Explain the selected text)'),
    '',
    t('지침:', 'Instructions:'),
    t('- 앱이 이 대화의 마지막 글을 그 기록의 답으로 옮깁니다. 마지막 글은 결론부터 몇 줄로 쓰고(근거는 쪽·식·절, 파일:줄), 풀어 쓴 설명은 그 앞의 글에 둡니다. record_answer로 이 기록에 따로 답하지 않습니다.', '- The app copies the last message of this conversation into the record as the answer. Write it conclusion first, in a few lines (grounds as page, equation, section or file:line); keep longer explanations in earlier messages. Do not answer this record yourself with record_answer.'),
    q.kind === '지시' && f.target.startsWith('concept-')
      ? t('- 개념노트를 고치는 일이면 rules(part: "concepts")를 한 번 읽고 concept_read → concept_edit로 고칩니다(연구자가 수정 검토에서 문단마다 봅니다).', '- To change the concept note, read rules (part: "concepts") once, then concept_read → concept_edit (the researcher reviews each paragraph in change review).')
      : q.kind === '지시'
      ? t('- 노트를 고치는 일이면 note_edit로 고칩니다(연구자가 수정 검토에서 문단마다 봅니다). 완료 조건과 보고가 필요한 큰 일이면 시작하지 말고 맡긴 일로 옮기자고 적습니다.', '- To change a note, use note_edit (the researcher reviews each paragraph in change review). If it is a large job that needs a done condition and a report, do not start it; suggest making it a delegated task.')
      : t('- 질문에는 답만 합니다. 파일과 노트는 고치지 않습니다.', '- Answer only; do not change files or notes.'),
    q.kind !== '지시' ? fixMarkRule() : null,
    t('- 모르면 모른다고 하고, 논문 · 노트에 없는 추론은 추론이라고 밝힙니다.', '- If you do not know, say so; mark reasoning that is not in the paper or note as your own inference.'),
  ].filter((l) => l !== null).join('\n')
}

/** 답을 달 수 있는 기록: 질문 · 지시와 에이전트가 남긴 메모 (12/28) */
const takesAnswers = (c: Pick<CommentEntry, 'kind' | 'by'>) => isAgentKind(c.kind) || isAgentMemo(c)

/** 질문 아래(다음 코멘트 머리 앞)에 답을 덧붙이고 상태를 답함으로. state가 null이면 상태를 적지 않는다(에이전트의 메모). 그사이 바뀐 파일도 덮어쓰지 않고 그 자리에만 끼운다 */
export function appendAnswer(root: string, target: string, id: string, by: string, body: string, now = new Date(), state: CommentState | null = '답함'): CommentFile {
  const file = commentsFile(root, target)
  if (!fs.existsSync(file)) throw new WorkbenchError(404, t('코멘트 파일이 없음', 'No comment file'))
  const lines = fs.readFileSync(file, 'utf8').split('\n')
  const head = lines.findIndex((l) => l.startsWith(`## ${id} · `))
  if (head === -1) throw new WorkbenchError(404, t(`질문이 없음: ${id}`, `No such question: ${id}`))
  let end = lines.findIndex((l, i) => i > head && /^## /.test(l))
  if (end === -1) end = lines.length
  while (end > head + 1 && !lines[end - 1]!.trim()) end--
  const block = ['', answerHead(by, now), '', guardBody(body), ...(state ? ['', `- 상태: ${state}`] : [])]
  lines.splice(end, 0, ...block)
  const text = lines.join('\n')
  writeAtomic(file, text.endsWith('\n') ? text : `${text}\n`)
  return parseComments(target, fs.readFileSync(file, 'utf8'))
}

/**
 * 에이전트가 쓴 답을 질문 · 지시 아래에 덧붙인다 (MCP record_answer · pnpm agent:answer). 덧붙이기라 hash 없이 쓰기 바로 전에 다시 읽는다.
 * 사용자가 쓴 기록은 답함. 에이전트가 물은 질문(by)은 사용자가 답한 뒤(답함) 반영하고 답하면 끝냄, 사용자가 아직 답하지 않았으면 대기 그대로 (10/16).
 */
export function agentAnswer(root: string, target: string, id: string, by: string, body: string, now = new Date()): CommentFile {
  const q = readComments(root, target).comments.find((c) => c.id === id)
  if (!q || !takesAnswers(q)) throw new WorkbenchError(404, t(`질문이나 지시가 없음: ${id}`, `No such question or instruction: ${id}`))
  // 에이전트의 메모에는 사용자가 글을 단 뒤에만 답한다: 메모끼리 답을 잇지 않는다 (12/28)
  if (isAgentMemo(q) && !q.answers.some((a) => a.by === USER_ANSWER_BY)) throw new WorkbenchError(409, t('사용자가 글을 달지 않은 메모에는 답하지 않습니다', 'A memo takes an answer only after the user wrote under it'))
  if (!body.trim()) throw new WorkbenchError(400, t('답이 비었음', 'The answer is empty'))
  if (body.length > 20000) throw new WorkbenchError(400, t('답이 너무 김 (2만 자까지)', 'The answer is too long (20,000 characters at most)'))
  const name = by.replace(/[\s·]+/g, ' ').trim().slice(0, 40) || 'agent'
  return appendAnswer(root, target, id, name, body, now, isAgentMemo(q) ? null : q.by ?(q.state === '답함' ? '끝냄' : '대기') : '답함')
}

/**
 * 사용자가 질문 · 지시 아래에 이어 쓴다 (10/15): `### 답 · 사용자 · <시각>`을 덧붙인다.
 * 에이전트가 쓴 기록(by)이면 사용자가 답한 것이라 답함, 사용자가 쓴 기록이면 다시 에이전트 차례라 대기.
 * 에이전트가 남긴 메모에도 단다 (12/28). 쓴 대화로 보내는 것은 recordOrigin.ts.
 */
export function replyToRecord(root: string, target: string, id: string, text: string, now = new Date()): CommentFile {
  const q = readComments(root, target).comments.find((c) => c.id === id)
  if (!q || !takesAnswers(q)) throw new WorkbenchError(404, t(`질문이나 지시가 없음: ${id}`, `No such question or instruction: ${id}`))
  if (!text.trim()) throw new WorkbenchError(400, t('글이 비었음', 'The text is empty'))
  if (text.length > 20000) throw new WorkbenchError(400, t('글이 너무 김 (2만 자까지)', 'The text is too long (20,000 characters at most)'))
  return appendAnswer(root, target, id, USER_ANSWER_BY, text, now, isAgentMemo(q) ? null : q.by ?'답함' : '대기')
}

/** 앱이 고침을 적용할 수 있는 대상: 연구 저장소의 Markdown 노트 (원고 · PDF는 아니다) */
export const canFix = (target: string) => /^(note|calc)-/.test(target)

/**
 * 답에 든 고침(```before/```after)을 노트에 적용한다 (10/7 사용자 요청). 사용자가 "노트에 적용"을 눌렀을 때만 부른다.
 * 기록 파일이 읽은 그대로이고(baseHash), 바꿀 글이 노트에 꼭 한 곳씩 있을 때만 바꾸며, 아니면 아무것도 쓰지 않는다.
 * 적용하면 그 질문 아래에 `### 답 · 앱`으로 적용했다고 남기고 질문을 끝냄으로 둔다.
 */
export function applyAnswerFixes(root: string, target: string, id: string, answer: number, baseHash: string, now = new Date()): CommentFile {
  if (!canFix(target)) throw new WorkbenchError(400, t('노트의 기록에서만 적용할 수 있습니다', 'This can be applied only from a note\'s records'))
  const file = commentsFile(root, target)
  if (!fs.existsSync(file)) throw new WorkbenchError(404, t('코멘트 파일이 없음', 'No comment file'))
  const raw = fs.readFileSync(file, 'utf8')
  if (hashOf(raw) !== baseHash) throw new ConflictError(t('다른 곳에서 코멘트 파일이 바뀌었음', 'The comment file changed elsewhere'), hashOf(raw))
  const f = parseComments(target, raw)
  const q = f.comments.find((c) => c.id === id)
  const a = q?.answers[answer]
  if (!q || !a || a.by !== 'claude') throw new WorkbenchError(404, t('적용할 답이 없음', 'No answer to apply'))
  if (q.answers.slice(answer + 1).some((later) => later.by === '앱')) throw new WorkbenchError(409, t('이미 노트에 적용한 답입니다', 'This answer is already applied to the note'))
  const fixes = parseNoteFixes(unguardBody(a.body))
  if (!fixes.length) throw new WorkbenchError(400, t('이 답에는 적용할 고침(before/after)이 없습니다', 'This answer has no fixes (before/after) to apply'))
  const source = commentSourceFile(root, f)
  if (!source || !source.endsWith('.md')) throw new WorkbenchError(404, t('고칠 노트 파일을 찾지 못했습니다', 'The note file to fix was not found'))
  const text = fs.readFileSync(source, 'utf8')
  const result = applyNoteFixes(text, fixes)
  if ('error' in result) throw new WorkbenchError(409, result.error)
  if (hashOf(fs.readFileSync(source, 'utf8')) !== hashOf(text)) throw new WorkbenchError(409, t('그사이 노트가 바뀌었습니다. 다시 눌러 주세요', 'The note changed in the meantime. Try again'))
  writeAtomic(source, result.text)
  return appendAnswer(root, target, id, '앱', `${fixes.length === 1 ? '고침을' : `고침 ${fixes.length}곳을`} 노트에 적용했습니다.`, now, '끝냄')
}
