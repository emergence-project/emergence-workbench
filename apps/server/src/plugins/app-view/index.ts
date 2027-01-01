/**
 * 앱 화면 보기 (확장 app-view, 2027-01-01 사용자 결정): 앱 안의 에이전트가 도는 앱의 실제 화면을 그림으로 본다.
 * 서버가 보이지 않는 크롬(chrome.ts)을 띄워 보기 전용 입구(door.ts)로 연다. 에이전트는 크롬도 입구도 만지지 못하고 그림만 받는다.
 * 그림은 파일로 남기지 않는다. 저장 · 삭제까지 눌러 보는 것은 예시 자료만 든 임시 앱(example.ts)에서만 한다.
 */
import { AppLookQuery, AppPicture } from '@rw/core/contract/appView'
import { APP_VIEW_MANIFEST } from '@rw/core/plugins/app-view'
import { parseBody, replies } from '../../contract.js'
import type { ServerPlugin } from '../index.js'
import { findChrome } from './chrome.js'
import { openExample, runningRoot } from './example.js'
import { AppEyes } from './look.js'
import { registerAppLook } from './mcp.js'

/** 예시 앱은 저장한 것을 이어서 볼 수 있게 조금 더 둔다. 닫히면 저장한 것도 사라진다 */
const EXAMPLE_IDLE_MS = 5 * 60_000

export const appViewPlugin: ServerPlugin = {
  manifest: APP_VIEW_MANIFEST,
  routes(app, ctx) {
    const chrome = () => { const file = findChrome(); return file ? { file } : undefined }
    const eyes = new AppEyes(app, { key: ctx.opts.key, port: ctx.opts.port }, chrome)
    const example = new AppEyes(app, {}, chrome, EXAMPLE_IDLE_MS, () => openExample({ root: runningRoot(), configDir: ctx.opts.configDir }))
    app.addHook('onClose', async () => { await Promise.all([eyes.end(), example.end()]) })
    app.get('/api/app-view/picture', replies(AppPicture), async (req, reply): Promise<AppPicture> => {
      reply.header('cache-control', 'no-store')
      const { example: inExample, ...q } = parseBody(AppLookQuery, req.query)
      return (inExample ? example : eyes).look(q)
    })
  },
  mcp: { perChat: true, instructions: 'app_look shows you a picture of a screen of the running app. Before you tell the user where something is in the app, look at that screen instead of guessing from names. Its steps open a menu or tab and scroll first.', register: registerAppLook },
}
