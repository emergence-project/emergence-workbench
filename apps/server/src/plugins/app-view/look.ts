/** 화면 하나를 열어 그림으로 (확장 app-view). 크롬과 입구는 처음 볼 때 열고, 한동안 쓰지 않으면 닫는다 */
import type { FastifyInstance } from 'fastify'
import type { AppLookQuery, AppPicture } from '@rw/core/contract/appView'
import { t } from '../../i18n.js'
import { WorkbenchError } from '../../workbench.js'
import { Chrome } from './chrome.js'
import { openDoor, VIEW_COOKIE, type Door } from './door.js'
import { hiddenScreen } from './hidden.js'

/** 쓰지 않으면 닫기까지: 크롬은 떠 있는 동안 메모리를 쓴다 */
const IDLE_MS = 2 * 60_000
/** 화면이 더 받지 않는다고 보는 조용한 시간, 기다리는 가장 긴 시간 */
const QUIET_MS = 500, SETTLE_MS = 8000, TOTAL_MS = 20_000
/** 어느 화면을 열어도 나가는 요청. 똑같이 막지만, 그림과 상관없어 에이전트에게 알리지 않는다 */
const ALWAYS = new Set(['POST /api/app-key/page', 'POST /api/agent-chats/main', 'GET /api/account', 'GET /api/multi-device', 'GET /api/google', 'GET /api/terminal',
  'GET /api/app-docs', 'GET /api/claude-accounts', 'GET /api/codex-accounts', 'GET /api/agent-chats/agents'])
const notShown = () => new WorkbenchError(403, t('계정과 기기 · 폰 연결 화면은 에이전트에게 보이지 않습니다', 'Account, device and phone link screens are not shown to agents'))

/** 앱이 화면을 그렸는가: 뼈대(#root)가 비어 있으면 아직이다 */
const DRAWN = 'document.readyState === "complete" && document.getElementById("root")?.childElementCount !== 0'

/** 크롬이 준 값의 한 칸 */
const field = (o: unknown, key: string): unknown => (typeof o === 'object' && o !== null ? Reflect.get(o, key) : undefined)

const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms))

export class AppEyes {
  private open: { chrome: Chrome; door: Door } | undefined
  private timer: NodeJS.Timeout | undefined
  private line: Promise<unknown> = Promise.resolve()
  private hidden = new Set<string>()
  private closed = false

  constructor(private readonly app: Pick<FastifyInstance, 'inject'>, private readonly at: { key?: string | undefined; port?: number | undefined }, private readonly find: () => { file: string; args?: readonly string[] } | undefined, private readonly idleMs = IDLE_MS) {}

  /** 한 번에 하나씩: 창을 여럿 띄우지 않는다 */
  async look(q: AppLookQuery): Promise<AppPicture> {
    if (hiddenScreen(q.to)) throw notShown()
    const run = this.line.then(() => this.take(q))
    this.line = run.catch(() => { /* 다음 차례는 그대로 */ })
    return run
  }

  private async ready(): Promise<{ chrome: Chrome; door: Door }> {
    if (this.open?.chrome.alive) return this.open
    await this.close()
    const found = this.find()
    if (!found) throw new WorkbenchError(503, t('앱이 도는 컴퓨터에 크롬이 없어 화면을 볼 수 없습니다', 'The app needs Chrome on the computer it runs on to show its screens'))
    const door = await openDoor(this.app, this.at, (method, path) => { const what = `${method} ${path}`; if (!ALWAYS.has(what)) this.hidden.add(what) })
    try {
      if (this.closed) throw new Error('closing')
      this.open = { chrome: Chrome.start(found.file, found.args), door }
      return this.open
    } catch (e) { await door.close(); throw e } // 크롬이 뜨지 못했다: 연 입구를 남기지 않는다
  }

  private async take(q: AppLookQuery): Promise<AppPicture> {
    if (this.closed) throw new WorkbenchError(503, t('앱이 닫히는 중입니다', 'The app is closing'))
    clearTimeout(this.timer)
    let late: NodeJS.Timeout | undefined
    try {
      const shown = this.shoot(q)
      shown.catch(() => { /* 시간이 다 된 뒤에 난 오류 */ })
      return await Promise.race([shown, new Promise<never>((_ok, no) => { late = setTimeout(() => no(new Error('timeout')), TOTAL_MS) })])
    } catch (e) {
      if (e instanceof WorkbenchError) throw e
      await this.close()
      throw new WorkbenchError(503, t('화면을 찍지 못했습니다. 한 번 더 해 보세요', 'The screen could not be captured. Try once more'))
    } finally {
      clearTimeout(late)
      if (this.open) { this.timer = setTimeout(() => void this.close(), this.idleMs); this.timer.unref() }
    }
  }

  private async shoot(q: AppLookQuery): Promise<AppPicture> {
    const { chrome, door } = await this.ready()
    this.hidden = new Set()
    const going = new Set<string>()
    let last = Date.now()
    const tab = await chrome.tab(({ method, params }) => {
      const id = String(params.requestId)
      if (method === 'Network.requestWillBeSent') going.add(id)
      // 거절된 답은 화면이 글을 읽지 않으면 끝났다는 알림이 오지 않는다: 머리를 받은 때를 끝으로 본다
      else if (method === 'Network.loadingFinished' || method === 'Network.loadingFailed' || (method === 'Network.responseReceived' && Number(field(params.response, 'status')) >= 400)) going.delete(id)
      else return
      last = Date.now()
    })
    try {
      await tab.send('Network.enable')
      await tab.send('Network.setCookie', { name: VIEW_COOKIE, value: door.token, url: door.url, httpOnly: true, sameSite: 'Strict' })
      await tab.send('Emulation.setDeviceMetricsOverride', { width: q.width, height: q.height, deviceScaleFactor: 1, mobile: q.width < 600 })
      await tab.send('Page.navigate', { url: `${door.url}/${q.to}` })
      const evaluate = async (expression: string) => field((await tab.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result, 'value')
      const until = Date.now() + SETTLE_MS
      let quiet = false
      const still = () => going.size === 0 && Date.now() - last > QUIET_MS
      while (!quiet && Date.now() < until) {
        await wait(100)
        if (!still()) continue
        // 파일을 다 받고 앱이 처음 그리는 동안에도 조용하다: 그려졌는지 묻고, 묻는 사이에 새로 받기 시작했으면 더 기다린다
        const drawn = (await evaluate(DRAWN)) === true
        quiet = drawn && still()
      }
      await Promise.race([evaluate('document.fonts.ready.then(() => 1)'), wait(1000)])
      const now = await evaluate('({ title: document.title, at: location.hash || "#/" })')
      const title = field(now, 'title'), at = field(now, 'at')
      if (typeof title !== 'string' || typeof at !== 'string') throw new Error('no page')
      // 앱이 다른 화면으로 넘겼을 수 있다: 찍기 바로 앞에 다시 본다
      if (hiddenScreen(at)) throw notShown()
      const { data } = await tab.send('Page.captureScreenshot', { format: 'jpeg', quality: 75 })
      return { jpeg: String(data), title, at, hidden: [...this.hidden].slice(0, 20), unfinished: !quiet }
    } finally { await tab.close() }
  }

  async close(): Promise<void> {
    clearTimeout(this.timer)
    const was = this.open
    this.open = undefined
    was?.chrome.stop()
    await was?.door.close()
  }

  /** 서버가 닫힌다 */
  async end(): Promise<void> { this.closed = true; await this.close() }
}
