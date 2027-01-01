/** 앱 화면 보기 (확장 app-view, 서버 plugins/app-view) */
import { z } from 'zod'

/** 화면을 연 뒤에 하는 것 하나: 이름으로 누르기(click) · 자리로 누르기(x, y) · 스크롤(scroll, 아래가 +) · 앞에서 누른 칸에 글 넣기(type, 예시 앱에서만) */
export const AppLookStep = z.object({
  click: z.string().trim().min(1).max(120).optional(),
  nth: z.number().int().min(1).max(100).optional(),
  x: z.number().int().min(0).max(1920).optional(),
  y: z.number().int().min(0).max(2000).optional(),
  scroll: z.number().int().min(-20000).max(20000).optional(),
  type: z.string().min(1).max(2000).optional(),
}).strict().refine((s) => {
  if (s.type !== undefined) return Object.values(s).filter((v) => v !== undefined).length === 1
  const point = s.x !== undefined && s.y !== undefined, half = (s.x === undefined) !== (s.y === undefined)
  if (half || (s.nth !== undefined && s.click === undefined)) return false
  return s.click !== undefined ? !point && s.scroll === undefined : s.scroll !== undefined || point
}, 'One step is { click, nth? } or { x, y } or { scroll, x?, y? } or { type }')
export type AppLookStep = z.infer<typeof AppLookStep>
/** 한 번에 하는 수 */
export const MAX_LOOK_STEPS = 10
export const AppLookSteps = z.array(AppLookStep).max(MAX_LOOK_STEPS)

const fromJson = (v: unknown): unknown => { if (typeof v !== 'string') return v; try { return JSON.parse(v) } catch { return null } }

/** 볼 화면: 앱 주소의 # 뒤 그대로 (예: #/settings). steps는 JSON 글 */
export const AppLookQuery = z.object({
  to: z.string().max(600).regex(/^#\/[^\s\u0000-\u001f]*$/),
  width: z.coerce.number().int().min(360).max(1920).default(1440),
  height: z.coerce.number().int().min(480).max(2000).default(900),
  steps: z.preprocess(fromJson, AppLookSteps).default([]),
  /** 진짜 앱 대신 예시 자료만 든 임시 앱에서 (서버 plugins/app-view/example.ts). 거기서는 저장 · 승인 · 삭제까지 된다 */
  example: z.preprocess((v) => v === true || v === '1', z.boolean()).default(false),
})
export type AppLookQuery = z.infer<typeof AppLookQuery>

export const AppStepDone = z.object({
  /** 누른 것의 이름. 이름이 없으면 빈 글 */
  name: z.string(),
  /** 이 누르기가 보냈지만 보기 전용이라 앱에 닿지 않은 쓰기 (방법과 주소) */
  refused: z.array(z.string()),
  /** 예시 앱: 이 걸음이 보낸 쓰기와 그 답 (방법, 주소, 상태 번호) */
  sent: z.array(z.string()).optional(),
  /** 예시 앱: 「확인」으로 받아 그대로 진행한 확인 창의 물음. 진짜 앱에서 「취소」로 닫은 것은 kept에 넣는다 */
  answered: z.string().optional(),
  /** 창 밖에 닿는 일이라 하지 않은 것 */
  kept: z.array(z.string()),
})
export type AppStepDone = z.infer<typeof AppStepDone>

export const AppPicture = z.object({
  /** JPEG, base64 */
  jpeg: z.string(),
  title: z.string(),
  /** 연 뒤의 주소: 앱이 다른 화면으로 넘겼으면 그 주소 */
  at: z.string(),
  /** 화면이 읽으려 했지만 보기 전용이라 주지 않은 주소 */
  hidden: z.array(z.string()),
  /** 다 그려지기를 기다리다 시간이 다 됐다 */
  unfinished: z.boolean(),
  /** 찍을 때 아직 답을 받지 못한 주소 */
  waiting: z.array(z.string()).default([]),
  /** 마친 걸음. 중간에 멈추면 그 앞까지 */
  steps: z.array(AppStepDone).default([]),
  /** 걸음이 멈춘 까닭 (에이전트에게, 영어) */
  stopped: z.string().optional(),
})
export type AppPicture = z.infer<typeof AppPicture>

/** 대화의 과정에 남는 한 줄: 연 주소와 누른 것. 예: #/settings › 「환경」 › ↓600. 예시 앱이면 맨 앞에 exampleName(화면 언어의 이름)을 적는다 */
export function appLookLine(input: Record<string, unknown>, exampleName = 'Example app'): string {
  const steps = AppLookSteps.safeParse(input.steps)
  return [input.example === true ? exampleName : '', typeof input.screen === 'string' ? input.screen : '', ...(steps.success ? steps.data : []).map((s) =>
    s.type !== undefined ? `“${s.type.length > 40 ? `${s.type.slice(0, 40)}…` : s.type}”` : s.click !== undefined ? `「${s.click}」${s.nth ? ` ${s.nth}` : ''}` : s.scroll !== undefined ? `${s.scroll < 0 ? '↑' : '↓'}${Math.abs(s.scroll)}` : `(${s.x}, ${s.y})`)].filter(Boolean).join(' › ')
}
