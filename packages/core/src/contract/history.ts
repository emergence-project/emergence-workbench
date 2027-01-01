/**
 * 파일 이력 API의 계약 (11/16 시안 N7ik 2절 ③′ 버전 기록). 서버 fileHistory.ts · routes/history.ts, 화면 api/history.ts · NoteHistory.tsx.
 * 노트 파일을 고친 커밋 목록과, 고른 커밋(들)의 전 · 후 글.
 */
import { z } from 'zod'

/**
 * 커밋 하나가 이 파일에서 바꾼 것 (12/1 이력 카드의 본문줄): 늘고 준 줄 수와 바뀐 곳(절마다 한 줄, 앞의 셋).
 * 목록을 읽을 때 모든 커밋을 견주지 않고, 카드가 화면에 보일 때 그 커밋만 읽는다 (GET …/history/change?path=&commit=)
 */
export const FileChangePlace = z.object({
  /** meta = 파일 머리의 속성(--- 사이), top = 첫 절 제목 앞, section = 절 */
  where: z.enum(['meta', 'top', 'section']),
  /** 절 제목 (section일 때만 글이 있다) */
  section: z.string(),
  /** 그 절에서 한 일: 더하기만 · 지우기만 · 고침 */
  kind: z.enum(['add', 'del', 'edit']),
  /** 바뀐 첫 줄의 앞부분 (지우기만 했으면 지운 줄). 제목만 바뀌었으면 빈 글 */
  text: z.string(),
}).strict()

export const FileChange = z.object({
  added: z.number().int(),
  removed: z.number().int(),
  places: z.array(FileChangePlace),
  /** places에 싣지 않은 바뀐 곳의 수 */
  more: z.number().int(),
}).strict()

export const FileCommit = z.object({
  hash: z.string(),
  short: z.string(),
  /** 커밋한 때 (ISO) */
  at: z.string(),
  subject: z.string(),
  /** 작성자와 Co-Authored-By. agent는 에이전트(Claude · Codex …)인지 */
  authors: z.array(z.object({ name: z.string(), agent: z.boolean() }).strict()),
  /** 그 커밋 때의 파일 경로 (이름을 바꾼 이력을 따라감) */
  path: z.string(),
  /** 블록 하나의 이력일 때 (명세 123): 그 커밋이 그 블록에서 바꾼 것 */
  change: FileChange.optional(),
  /** 에이전트가 작은 실수를 바로 고친 커밋 (명세 136 5): 고친 이유들. reverted = 버전 기록에서 되돌렸다 */
  fix: z.object({ reasons: z.array(z.string()), reverted: z.boolean().optional() }).strict().optional(),
}).strict()

export const FileHistory = z.object({ commits: z.array(FileCommit) }).strict()

/** POST /researches/:rid/history/revert: 작은 고침 하나 되돌리기 (사용자만) */
export const FixRevertBody = z.object({ path: z.string(), commit: z.string().regex(/^[0-9a-f]{7,40}$/i) }).strict()
/** POST /researches/:rid/history/restore: 작업 노트를 그 커밋 때의 글로 되돌린다 (명세 156, 사용자만) */
export const VersionRestoreBody = FixRevertBody
export const FixReverted = z.object({ ok: z.literal(true), hash: z.string() }).strict()

export const FileVersions = z.object({
  before: z.string(),
  after: z.string(),
  /** 고른 커밋이 이 파일의 이력에 있는지 */
  found: z.boolean(),
}).strict()

/**
 * 문서 정보 칸 「고친 때」 (11/30 「화면 결정 모음」 8e): 그 파일의 마지막 커밋(쓴 날짜 · 누가)과 커밋하지 않은 고침이 있는지.
 * git이 아니거나 읽지 못하면 commit은 null, uncommitted는 false (화면은 칸을 숨긴다)
 */
export const FileLastChange = z.object({
  commit: z.object({
    /** 쓴 날짜 (git author date, ISO) */
    at: z.string(),
    authors: FileCommit.shape.authors,
  }).strict().nullable(),
  /** 커밋하지 않은 고침(새 파일 포함)이 있는지 */
  uncommitted: z.boolean(),
  /** 쓴 이 (명세 156, 노트와 개념노트만): 이 파일을 고친 모두, 먼저 쓴 이가 앞. git 기록이 없으면 없음 */
  writers: FileCommit.shape.authors.optional(),
}).strict()

/** 저장본이 언제, 누가, 어느 커밋 · 브랜치의 것인지 (병합 편집기, 2027-01-01). git은 이 파일이 git에 든 것일 때만 있다 */
export const FileSaved = z.object({
  /** 이 컴퓨터의 파일을 마지막으로 쓴 때 (ISO) */
  mtime: z.string(),
  git: z.object({ branch: z.string(), short: z.string(), last: FileLastChange }).strict().optional(),
}).strict()

export type FileSaved = z.infer<typeof FileSaved>
export type FileChange = z.infer<typeof FileChange>
export type FileChangePlace = z.infer<typeof FileChangePlace>
export type FileCommit = z.infer<typeof FileCommit>
export type FileLastChange = z.infer<typeof FileLastChange>
export type FileHistory = z.infer<typeof FileHistory>
export type FixReverted = z.infer<typeof FixReverted>
export type FileVersions = z.infer<typeof FileVersions>
