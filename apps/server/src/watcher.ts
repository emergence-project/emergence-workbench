import chokidar, { type FSWatcher } from 'chokidar'
import fs from 'node:fs'
import path from 'node:path'
import { parseBlock } from '@rw/core'
import { hashOf } from './fsutil.js'
import { statementsDir } from './statements.js'

/**
 * workbench 파일 변경 알림. 에이전트나 다른 편집기가 파일을 바꾸면 화면이 알 수 있게 한다.
 * AAD의 VaultWatcher(apps/backend/src/adapters/filesystem/VaultWatcher.ts)에서 방법만 가져왔다:
 * 쓰기가 끝날 때까지 기다리기, 숨김·임시 파일 무시, 내용 해시 전달.
 * 화면은 자기가 아는 해시와 비교해, 자기가 저장한 변경인지 바깥 변경인지 가린다.
 */
type Target =
  | { type: 'journal'; date: string }
  | { type: 'research' }
  | { type: 'preamble' }
  | { type: 'comments'; target: string }
  | { type: 'tasks'; id: string }
  | { type: 'problems' }
  | { type: 'outputs' }
  | { type: 'note'; file: string }
  | { type: 'sources' }

export type WorkbenchEvent =
  | { type: 'journal'; research: string; date: string }
  | { type: 'research'; research: string }
  | { type: 'preamble'; research: string }
  | { type: 'statement'; research: string; id: string; hash: string | null }
  | { type: 'comments'; research: string; target: string }
  | { type: 'tasks'; research: string; id: string }
  /** 흐름과 시도 파일(workbench/problems/<id>/*.yaml)이 바뀜 */
  | { type: 'problems'; research: string }
  /** 작업물 폴더(workbench/outputs/<id>/, 12/2)의 파일이 바뀜: 건넨 판 · 사용자가 폴더에서 고친 것 */
  | { type: 'outputs'; research: string }
  /** 기록 저절로 올리기의 결과가 바뀜 (실패가 생기거나 풀림, routes/feedback.ts). 파일 변경이 아니다 */
  | { type: 'records-publish'; research: string }
  /** 에이전트 대화가 바뀜 (routes/agentChats.ts). 파일 변경이 아니다 */
  | { type: 'agent-chat'; research: string; id: string }
  /** 터미널 세션(터미널에서 띄운 Claude Code · Codex)의 상태가 바뀜 (훅, routes/agentHooks.ts). 파일 변경이 아니다 */
  | { type: 'agent-hooks'; research: null }
  /** 개인 저장소에서 피드백 처리 기록(status.yaml 등)을 새로 받음 (routes/feedback.ts). 앱을 다시 시작하지 않아도 피드백 화면이 다시 읽는다 (11/4) */
  | { type: 'feedback'; research: null }
  /** 앱 안의 GitHub 로그인이 끝나거나 풀림 (githubAccount.ts). 파일 변경이 아니다 */
  | { type: 'account'; research: null }
  /** Claude · Codex 계정 목록이 바뀜: 뒤에서 한도를 채움 (claudeAccounts.ts refreshLimits). 파일 변경이 아니다 */
  | { type: 'agent-accounts'; research: null }
  /** 앱 업데이트 상태가 바뀜: 화면을 바꿔 끼움 · 다시 시작 대기 (routes/settings.ts). 창이 /api/app/status를 다시 읽는다 */
  | { type: 'app'; research: null }
  /** 설정 › 기능에서 플러그인을 설치 · 제거함 (routes/plugins.ts). 창이 /api/plugins를 다시 읽고 그 기능의 자리를 다시 그린다 */
  | { type: 'plugins'; research: null }
  /** 에이전트가 쓰는 중인 글 (다 쓰기 전, 0.3초마다). 대화를 다시 받지 않고 열린 대화에 그대로 보인다 */
  | { type: 'agent-draft'; research: string; id: string; text: string }
  /** 노트 파일(workbench/notes/…, workbench/calc/…, workbench/topics/<주제>/<노트>/…). file은 저장소 기준 경로(원고 화면의 file과 같다) */
  | { type: 'note'; research: string; file: string; hash: string | null }
  /** research.yaml sources의 파일(작업 목록·검토 문서·참고문헌)이 바뀜. 작업 탭·개괄이 다시 읽는다 */
  | { type: 'sources'; research: string }
  /** 공용 라이브러리 파일이 바뀜. 어느 프로젝트의 것도 아니다. file은 라이브러리 기준 경로 */
  | { type: 'library'; research: null; part: 'concepts' | 'figures' | 'papers' | 'records' | 'study'; file: string }

/** workbench 안의 어떤 파일인지. 알림 대상이 아니면 null */
export function classify(root: string, file: string): Target | null {
  const rel = path.relative(root, file).split(path.sep)
  if (rel.some((p) => p.startsWith('.'))) return null
  const [a, b] = rel
  if (rel.length === 2 && a === 'log') {
    const m = /^(\d{4}-\d{2}-\d{2})\.md$/.exec(b!)
    return m ? { type: 'journal', date: m[1]! } : null
  }
  if (rel.length === 2 && a === 'comments' && b!.endsWith('.md')) return { type: 'comments', target: b!.slice(0, -3) }
  if (rel.length === 2 && a === 'tasks' && b!.endsWith('.md')) return { type: 'tasks', id: b!.slice(0, -3) }
  // 작업 옆의 실행 기록: 작업 문서의 부록과 근거의 사실이 다시 읽는다 (명세 107 C10)
  if (rel.length === 2 && a === 'tasks' && b!.endsWith('.runs.jsonl')) return { type: 'tasks', id: b!.slice(0, -'.runs.jsonl'.length) }
  if (rel.length === 2 && a === 'tasks' && b!.endsWith('.attempts.jsonl')) return { type: 'tasks', id: b!.slice(0, -'.attempts.jsonl'.length) }
  if (rel.length === 3 && a === 'problems' && rel[2]!.endsWith('.yaml')) return { type: 'problems' }
  if (a === 'outputs' && rel.length >= 3) return { type: 'outputs' }
  if (rel.length === 1 && a === 'research.yaml') return { type: 'research' }
  // 프로젝트 규칙·결정 (10/13): 검토 대기 수에 들어가므로 작업 탭이 다시 읽는다
  if (rel.length === 2 && (a === 'rules' || a === 'decisions') && b!.endsWith('.md')) return { type: 'sources' }
  if (rel.length === 3 && a === 'rules' && rel[2]!.endsWith('.md')) return { type: 'sources' }
  // 운영 문서 (명세 158): 연 글은 노트와 같은 알림으로 다시 읽는다
  if (a === 'operations' && (rel.length === 2 || rel.length === 3) && rel[rel.length - 1]!.endsWith('.md')) return { type: 'note', file: ['workbench', ...rel].join('/') }
  // 주제 폴더(10/13): topic.yaml은 주제 목록이 바뀐 것(research.yaml과 같은 알림), 그 안의 노트 폴더는 노트
  if (rel.length === 3 && a === 'topics' && rel[2] === 'topic.yaml') return { type: 'research' }
  if (a === 'topics' && rel.length >= 4 && /\.(md|tex|ya?ml)$/.test(rel[rel.length - 1]!)) return { type: 'note', file: ['workbench', ...rel].join('/') }
  if (rel.length === 1 && (a === 'preamble.tex' || a === 'macros.tex')) return { type: 'preamble' }
  // 그림(figures/)·받아 둔 PDF(materials/)는 노트 화면·자료 목록이 다시 읽도록 sources 알림으로 (10/15)
  if ((a === 'figures' || a === 'materials') && rel.length >= 2) return { type: 'sources' }
  if ((a === 'notes' || a === 'calc') && rel.length >= 2 && /\.(md|tex|ya?ml)$/.test(rel[rel.length - 1]!)) {
    return { type: 'note', file: ['workbench', ...rel].join('/') }
  }
  return null
}

export function watchWorkbench(research: string, root: string, emit: (e: WorkbenchEvent) => void): FSWatcher {
  // 저장소의 진술 폴더(statements/)도 함께 본다
  const stmts = statementsDir(root)
  const bases = stmts ? [root, stmts] : [root]
  const watcher = chokidar.watch(bases, {
    ignoreInitial: true,
    awaitWriteFinish: { stabilityThreshold: 150, pollInterval: 50 },
    ignored: (file) => {
      const base = bases.find((b) => file === b || file.startsWith(b + path.sep))
      const rel = base ? path.relative(base, file) : ''
      return rel !== '' && rel.split(path.sep).some((p) => p.startsWith('.'))
    },
  })
  watcher.on('all', (event, file) => {
    if (event !== 'add' && event !== 'change' && event !== 'unlink') return
    if (stmts && file.startsWith(stmts + path.sep)) {
      if (!file.endsWith('.tex') || path.dirname(file) !== stmts) return
      const content = event === 'unlink' ? null : readOrNull(file)
      const id = (content && parseBlock(content).meta.id) || path.basename(file, '.tex')
      return emit({ type: 'statement', research, id, hash: content === null ? null : hashOf(content) })
    }
    const t = classify(root, file)
    if (!t) return
    const hash = () => { const c = event === 'unlink' ? null : readOrNull(file); return c === null ? null : hashOf(c) }
    if (t.type === 'note') {
      emit({ type: 'note', research, file: t.file, hash: hash() })
    } else {
      emit({ ...t, research })
    }
  })
  // 감시 오류(권한, 너무 많은 파일, 지워진 폴더)는 처리하지 않으면 서버 전체가 죽는다: 알리고 계속 간다 (안정성 검토 #18)
  watcher.on('error', (err) => console.warn(`[watch] ${research}: ${String(err)}`))
  return watcher
}

/** 알림을 받은 사이에 지워졌거나 읽을 수 없는 파일은 없는 것으로 본다 (감시 처리 중 예외가 서버를 죽이지 않게) */
export function readOrNull(file: string): string | null {
  try { return fs.readFileSync(file, 'utf8') } catch { return null }
}
