/** 화면 하나를 열어 그림으로 (확장 app-view). 크롬과 입구는 처음 볼 때 열고, 한동안 쓰지 않으면 닫는다 */
import type { FastifyInstance } from 'fastify'
import type { AppLookQuery, AppPicture, AppStepDone } from '@rw/core/contract/appView'
import { t } from '../../i18n.js'
import { WorkbenchError } from '../../workbench.js'
import { Chrome } from './chrome.js'
import { openDoor, VIEW_COOKIE, type Door } from './door.js'
import { hiddenScreen } from './hidden.js'
import { field, guardTab, keptHere, takeStep } from './press.js'

/** 쓰지 않으면 닫기까지: 크롬은 떠 있는 동안 메모리를 쓴다 */
const IDLE_MS = 2 * 60_000
/** 화면이 더 받지 않는다고 보는 조용한 시간, 기다리는 가장 긴 시간 */
const QUIET_MS = 500, SETTLE_MS = 8000, TOTAL_MS = 20_000
/** 걸음 하나 뒤에 기다리는 가장 긴 시간과, 그만큼 늘어나는 전체 시간. 눌러서 바뀌는 모습(펼치기 등)이 끝날 만큼은 늘 기다린다 */
const STEP_MS = 3000, STEP_TOTAL_MS = 5000, STEP_LEAST_MS = 300
/** 이만큼 답이 없는 요청은 기다리지 않고 찍는다 (도는 앱에는 오래 걸리는 요청이 늘 하나쯤 있다). 그 주소는 에이전트에게 알린다. 걸음 뒤에는 그 걸음이 부른 요청만 기다린다 */
const SLOW_MS = 5000, STEP_SLOW_MS = 2000
/** 어느 화면을 열어도 나가는 요청. 똑같이 막지만, 그림과 상관없어 에이전트에게 알리지 않는다 */
const ALWAYS = new Set(['POST /api/app-key/page', 'POST /api/agent-chats/main', 'GET /api/account', 'GET /api/multi-device', 'GET /api/google', 'GET /api/terminal',
  'GET /api/app-docs', 'GET /api/claude-accounts', 'GET /api/codex-accounts', 'GET /api/agent-chats/agents'])
const notShown = () => new WorkbenchError(403, t('계정과 기기 · 폰 연결 화면은 에이전트에게 보이지 않습니다', 'Account, device and phone link screens are not shown to agents'))

/** 앱이 화면을 그렸는가: 뼈대(#root)가 비어 있으면 아직이다 */
const DRAWN = 'document.readyState === "complete" && document.getElementById("root")?.childElementCount !== 0'

const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms))

type Shot = Omit<AppLookQuery, 'example'>

export class AppEyes {
  private open: { chrome: Chrome; door: Door } | undefined
  private timer: NodeJS.Timeout | undefined
  private line: Promise<unknown> = Promise.resolve()
  private hidden = new Set<string>()
  private closed = false

  /** example: 예시 앱을 띄우는 일(example.ts). 주면 진짜 앱 대신 그 앱을 열고, 거기서는 저장까지 되므로 보기 전용의 막기를 두지 않는다 */
  constructor(private readonly app: Pick<FastifyInstance, 'inject'>, private readonly at: { key?: string | undefined; port?: number | undefined }, private readonly find: () => { file: string; args?: readonly string[] } | undefined, private readonly idleMs = IDLE_MS, private readonly example?: () => Promise<Door>) {}

  /** 한 번에 하나씩: 창을 여럿 띄우지 않는다 */
  async look({ steps = [], ...at }: Omit<AppLookQuery, 'steps' | 'example'> & { steps?: AppLookQuery['steps'] }): Promise<AppPicture> {
    if (!this.example && hiddenScreen(at.to)) throw notShown()
    const run = this.line.then(() => this.take({ ...at, steps }))
    this.line = run.catch(() => { /* 다음 차례는 그대로 */ })
    return run
  }

  private async ready(): Promise<{ chrome: Chrome; door: Door }> {
    if (this.open?.chrome.alive) return this.open
    await this.close()
    const found = this.find()
    if (!found) throw new WorkbenchError(503, t('앱이 도는 컴퓨터에 크롬이 없어 화면을 볼 수 없습니다', 'The app needs Chrome on the computer it runs on to show its screens'))
    const door = this.example ? await this.example() : await openDoor(this.app, this.at, (method, path) => { const what = `${method} ${path}`; if (!ALWAYS.has(what)) this.hidden.add(what) })
    try {
      if (this.closed) throw new Error('closing')
      this.open = { chrome: Chrome.start(found.file, Number(new URL(door.url).port), found.args), door }
      return this.open
    } catch (e) { await door.close(); throw e } // 크롬이 뜨지 못했다: 연 입구를 남기지 않는다
  }

  private async take(q: Shot): Promise<AppPicture> {
    if (this.closed) throw new WorkbenchError(503, t('앱이 닫히는 중입니다', 'The app is closing'))
    clearTimeout(this.timer)
    let late: NodeJS.Timeout | undefined
    const ms = TOTAL_MS + q.steps.length * STEP_TOTAL_MS
    const timeout = () => new Error(`timeout after ${ms / 1000}s, no answer from Chrome to: ${this.open?.chrome.pending.join(', ') || 'nothing asked'}`)
    try {
      // 예시 앱이 켜지는 시간은 찍는 시간에 넣지 않는다 (example.ts가 따로 잰다)
      if (this.example) await this.ready()
      const shown = this.shoot(q)
      shown.catch(() => { /* 시간이 다 된 뒤에 난 오류 */ })
      return await Promise.race([shown, new Promise<never>((_ok, no) => { late = setTimeout(() => no(timeout()), ms) })])
    } catch (e) {
      if (e instanceof WorkbenchError) throw e
      await this.close()
      // 화면의 글은 그대로 두고 까닭은 cause에 남긴다: CI 기록에서 시간 초과인지 크롬이 꺼진 것인지 가른다
      throw Object.assign(new WorkbenchError(503, t('화면을 찍지 못했습니다. 한 번 더 해 보세요', 'The screen could not be captured. Try once more')), { cause: e })
    } finally {
      clearTimeout(late)
      if (this.open) { this.timer = setTimeout(() => void this.close(), this.idleMs); this.timer.unref() }
    }
  }

  private async shoot(q: Shot): Promise<AppPicture> {
    const { chrome, door } = await this.ready(), example = !!this.example
    this.hidden = new Set()
    const going = new Map<string, { at: number; page: unknown; what: string }>()
    let last = Date.now(), asked = '', sent: string[] = []
    const tab = await chrome.tab(({ method, params }) => {
      // 확인 창은 「취소」로 닫는다. 떠날 때 묻는 창만 그대로 떠난다. 예시 앱에서는 「확인」을 누른다
      if (method === 'Page.javascriptDialogOpening') {
        const leaving = params.type === 'beforeunload'
        if (!leaving) asked = `"${String(params.message).slice(0, 200)}"`
        void tab.send('Page.handleJavaScriptDialog', { accept: leaving || example }).catch(() => { /* 탭이 닫혔다 */ })
        return
      }
      // 쪽을 다시 불러오면 앞 쪽의 요청은 끝났다는 알림이 오지 않는다
      const frame = method === 'Page.frameNavigated' ? params.frame : undefined
      if (frame && field(frame, 'parentId') === undefined) for (const [id, r] of going) if (r.page !== field(frame, 'loaderId')) going.delete(id)
      const id = String(params.requestId)
      if (example && method === 'Network.responseReceived') {
        const what = going.get(id)?.what ?? 'GET '
        if (!/^(GET|HEAD|OPTIONS) /.test(what) && !ALWAYS.has(what)) sent.push(`${what} → ${String(field(params.response, 'status'))}`)
      }
      if (method === 'Network.requestWillBeSent') going.set(id, { at: Date.now(), page: params.loaderId, what: `${String(field(params.request, 'method'))} ${String(field(params.request, 'url')).slice(door.url.length).split('?')[0]}` })
      // 거절된 답은 화면이 글을 읽지 않으면 끝났다는 알림이 오지 않는다: 머리를 받은 때를 끝으로 본다
      else if (method === 'Network.loadingFinished' || method === 'Network.loadingFailed' || (method === 'Network.responseReceived' && Number(field(params.response, 'status')) >= 400)) going.delete(id)
      else return
      last = Date.now()
    })
    try {
      await tab.send('Network.enable')
      if (door.token) await tab.send('Network.setCookie', { name: VIEW_COOKIE, value: door.token, url: door.url, httpOnly: true, sameSite: 'Strict' })
      await tab.send('Emulation.setDeviceMetricsOverride', { width: q.width, height: q.height, deviceScaleFactor: 1, mobile: q.width < 600 })
      await chrome.send('Browser.setDownloadBehavior', { behavior: 'deny' })
      // 앞의 대화가 누른 것(접은 칸 · 적던 글)이 이 창에 남지 않게
      await tab.send('Storage.clearDataForOrigin', { origin: door.url, storageTypes: 'local_storage,indexeddb,cache_storage,service_workers' })
      await guardTab(tab.send)
      await tab.send('Page.navigate', { url: `${door.url}/${q.to}` })
      const evaluate = async (expression: string) => field((await tab.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result, 'value')
      const settle = async (ms: number, slow: number, from = 0) => {
        const still = () => Date.now() - last > QUIET_MS && [...going.values()].every((r) => r.at < from || Date.now() - r.at > slow)
        const until = Date.now() + ms
        while (Date.now() < until) {
          await wait(100)
          // 파일을 다 받고 앱이 처음 그리는 동안에도 조용하다: 그려졌는지 묻고, 묻는 사이에 새로 받기 시작했으면 더 기다린다
          if (still() && (await evaluate(DRAWN)) === true && still()) return true
        }
        return false
      }
      // 앱이 다른 화면으로 넘겼거나, 누른 것이 계정 화면을 열었을 수 있다: 찍기와 누르기 바로 앞에 다시 본다
      const here = async () => {
        const now = await evaluate('({ title: document.title, at: location.hash || "#/", app: location.origin + location.pathname })')
        const title = field(now, 'title'), at = field(now, 'at')
        if (typeof title !== 'string' || typeof at !== 'string') throw new Error('no page')
        if (!example && hiddenScreen(at)) throw notShown()
        if (field(now, 'app') !== `${door.url}/`) throw new WorkbenchError(409, t('누른 것이 앱 화면 밖의 쪽을 열어 찍지 않았습니다', 'That step opened a page that is not an app screen, so no picture was taken'))
        return { title, at }
      }
      let quiet = await settle(SETTLE_MS, SLOW_MS), stopped: string | undefined
      const steps: AppStepDone[] = []
      for (const s of q.steps) {
        await here()
        await keptHere(evaluate); asked = ''; sent = []
        const before = this.hidden, from = Date.now()
        this.hidden = new Set()
        const did = await takeStep(tab.send, evaluate, s, { ...q, typing: example })
        if ('stopped' in did) { this.hidden = before; stopped = did.stopped; break }
        await wait(STEP_LEAST_MS)
        quiet = await settle(STEP_MS, STEP_SLOW_MS, from)
        await here()
        steps.push({ name: did.name, refused: [...this.hidden].filter((x) => !x.startsWith('GET ')), ...(sent.length && { sent: [...new Set(sent)].slice(0, 10) }), ...(asked && example && { answered: asked }), kept: [...await keptHere(evaluate), ...(asked && !example ? [`a browser dialog, answered with Cancel: ${asked}`] : [])] })
        this.hidden = new Set([...before, ...[...this.hidden].filter((x) => x.startsWith('GET '))])
      }
      await Promise.race([evaluate('document.fonts.ready.then(() => 1)'), wait(1000)])
      const { title, at } = await here()
      const { data } = await tab.send('Page.captureScreenshot', { format: 'jpeg', quality: 75 })
      const waiting = [...new Set([...going.values()].map((r) => r.what))].slice(0, 10)
      return { jpeg: String(data), title, at, hidden: [...this.hidden].slice(0, 20), unfinished: !quiet || waiting.length > 0, waiting, steps, ...(stopped && { stopped }) }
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
