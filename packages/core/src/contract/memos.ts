/**
 * 홈 「한 일 달력」 아래의 메모 계약 (12/1 사용자 결정 「어디에도 속하지 않는 메모 한 목록」). 서버 looseMemos.ts · routes/memos.ts, 화면 api/memos.ts · DayMemos.tsx.
 * 어느 프로젝트에도 속하지 않는 앱 메모. 피드백 폴더 안 memos/에 날짜 파일로 두어 개인 저장소로 맥 사이에 함께 보인다(docs/feedback/README.md 「메모」).
 */
import { z } from 'zod'

export const Memo = z.object({
  /** m-YYYYMMDD-HHMMSS-xxxx: 쓴 날 · 때와 덧붙인 글자 */
  id: z.string(),
  /** 쓴 날 (YYYY-MM-DD) */
  date: z.string(),
  /** 쓴 시각 (HH:MM) */
  time: z.string(),
  text: z.string(),
  done: z.boolean(),
  /** 고칠 때 baseHash로 보낸다 (이 메모의 지금 모습) */
  hash: z.string(),
  /**
   * 지금 글을 에이전트가 썼을 때만 (12/28): 누가 · 언제, before = 에이전트가 고치기 전의 글(에이전트가 새로 적은 메모면 없음).
   * 사용자가 글을 고치거나 되돌리면 사라진다
   */
  agent: z.object({ by: z.string(), date: z.string(), time: z.string(), before: z.string().optional() }).strict().optional(),
}).strict()

/** 메모를 적고 고친 에이전트의 이름 (도구만 보낸다. 화면은 보내지 않는다) */
const AgentName = z.string().regex(/^[a-z][a-z0-9-]{0,19}$/).optional()

/** GET /api/memos: on = 메모를 둘 곳(피드백 폴더)이 있는지. 없으면 화면이 메모 칸을 숨긴다. 차례는 최근에 쓴 것부터 */
export const Memos = z.object({ on: z.boolean(), memos: z.array(Memo) }).strict()

/** POST /api/memos */
export const NewMemoBody = z.object({ text: z.string(), agent: AgentName }).strict()

/** PATCH /api/memos/:id: 글 고치기 또는 끝냄 · 다시 열기 */
export const EditMemoBody = z.object({ baseHash: z.string(), text: z.string().optional(), done: z.boolean().optional(), agent: AgentName }).strict()

/** DELETE /api/memos/:id · POST /api/memos/:id/feedback */
export const MemoBaseBody = z.object({ baseHash: z.string() }).strict()

/** 고친 뒤 · 지운 뒤의 목록 */
export const MemoSaved = Memos

/** POST /api/memos/:id/feedback: 피드백 「제안」으로 옮긴 뒤. key = 피드백 화면의 그 항목 */
export const MemoMoved = z.object({ key: z.string(), list: Memos }).strict()

/** POST /api/researches/:rid/memos/:id: 그 프로젝트의 기록에 「메모」로 옮긴 뒤. title = 프로젝트 이름, record = 기록 id */
export const MemoToProject = z.object({ title: z.string(), record: z.string(), list: Memos }).strict()

/** 메모 글의 최대 글자 수. 넘는 글은 서버가 자르므로, 화면이 글에 태그를 더할 때 먼저 본다 */
export const MEMO_MAX = 4000

export type MemoToProject = z.infer<typeof MemoToProject>
export type Memo = z.infer<typeof Memo>
export type Memos = z.infer<typeof Memos>
export type MemoMoved = z.infer<typeof MemoMoved>
