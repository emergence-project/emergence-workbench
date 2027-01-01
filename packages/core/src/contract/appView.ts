/** 앱 화면 보기 (확장 app-view, 서버 plugins/app-view) */
import { z } from 'zod'

/** 볼 화면: 앱 주소의 # 뒤 그대로 (예: #/settings) */
export const AppLookQuery = z.object({
  to: z.string().max(600).regex(/^#\/[^\s\u0000-\u001f]*$/),
  width: z.coerce.number().int().min(360).max(1920).default(1440),
  height: z.coerce.number().int().min(480).max(2000).default(900),
})
export type AppLookQuery = z.infer<typeof AppLookQuery>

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
})
export type AppPicture = z.infer<typeof AppPicture>
