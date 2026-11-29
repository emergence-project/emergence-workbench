/**
 * 파일 이력 API의 계약 (11/16 시안 N7ik 2절 ③′ 이력 보기). 서버 fileHistory.ts · routes/history.ts, 화면 api/history.ts · NoteHistory.tsx.
 * 노트 파일을 고친 커밋 목록과, 고른 커밋(들)의 전 · 후 글.
 */
import { z } from 'zod'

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
}).strict()

export const FileHistory = z.object({ commits: z.array(FileCommit) }).strict()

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
}).strict()

export type FileCommit = z.infer<typeof FileCommit>
export type FileLastChange = z.infer<typeof FileLastChange>
export type FileHistory = z.infer<typeof FileHistory>
export type FileVersions = z.infer<typeof FileVersions>
