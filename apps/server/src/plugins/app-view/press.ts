/**
 * 보이지 않는 창에서 누르기 · 스크롤 (확장 app-view 2/4).
 * 앱에 적는 것은 보기 전용 입구(door.ts)가 거절한다. 여기서는 입구를 거치지 않고 창 밖에 닿는 것을 막는다:
 * 클립보드, 메일 같은 다른 앱의 주소, 새 창, 인쇄, 내려받기, 파일 고르기, 마이크 · 화면 찍기.
 * 이 컴퓨터의 다른 포트는 chrome.ts가 막는다(모든 연결이 입구로 온다).
 */
import type { AppLookStep } from '@rw/core/contract/appView'

type Send = (method: string, params?: Record<string, unknown>) => Promise<Record<string, unknown>>
type Evaluate = (expression: string) => Promise<unknown>
export const field = (o: unknown, key: string): unknown => (typeof o === 'object' && o !== null ? Reflect.get(o, key) : undefined)

/** 모든 문서가 열리기 전에 돈다. 막은 것의 이름은 __rwKept에 모은다 */
const GUARD = `(() => {
  const kept = []
  Object.defineProperty(window, '__rwKept', { value: () => kept.splice(0) })
  const keep = (what) => { if (!kept.includes(what)) kept.push(what) }
  const no = (what) => () => { keep(what); return Promise.reject(new DOMException('View only', 'NotAllowedError')) }
  window.open = () => { keep('a new window'); return null }
  window.print = () => keep('printing')
  if (window.Clipboard) for (const k of ['write', 'writeText', 'read', 'readText']) Clipboard.prototype[k] = no('the clipboard')
  const exec = Document.prototype.execCommand
  Document.prototype.execCommand = function (name, ...rest) { if (/^(copy|cut|paste)$/i.test(name)) { keep('the clipboard'); return false } return exec.call(this, name, ...rest) }
  if (window.MediaDevices) for (const k of ['getUserMedia', 'getDisplayMedia']) MediaDevices.prototype[k] = no('the microphone, camera or screen')
  const outside = (a) => {
    if (a.hasAttribute('download')) return 'a download'
    if (!/^https?:$/.test(a.protocol)) return /^(blob|data|javascript):$/.test(a.protocol) ? '' : 'a link to another program'
    return a.origin !== location.origin ? 'a link outside the app' : a.target && a.target !== '_self' ? 'a new window' : ''
  }
  addEventListener('click', (e) => {
    const a = e.composedPath().find((x) => x instanceof HTMLAnchorElement && x.href), what = a && outside(a)
    if (what) { e.preventDefault(); keep(what) }
  }, true)
  const click = HTMLElement.prototype.click
  HTMLAnchorElement.prototype.click = function () { const what = this.href && outside(this); if (what) keep(what); else click.call(this) }
})()`

/** 탭을 열고 화면을 부르기 전에 */
export async function guardTab(send: Send): Promise<void> {
  await send('Page.enable')
  await send('Page.addScriptToEvaluateOnNewDocument', { source: GUARD })
  await send('Page.setInterceptFileChooserDialog', { enabled: true })
}

/** 막은 것의 이름을 꺼내고 비운다 */
export const keptHere = async (evaluate: Evaluate): Promise<string[]> => { const k = await evaluate('window.__rwKept ? window.__rwKept() : []'); return Array.isArray(k) ? k.map(String) : [] }

/** 누를 것의 이름들: 사람이 읽는 글이 먼저다 */
const NAMES = `const norm = (s) => String(s ?? '').replace(/\\s+/g, ' ').trim()
  const names = (e) => [e.getAttribute('aria-label'), e.innerText, e.getAttribute('title'), e.getAttribute('data-tip'), e.getAttribute('placeholder'), e.getAttribute('data-ui')].map(norm).filter(Boolean)`

/** 이름으로 찾는다: 글이 똑같은 누르는 부품 → 글이 똑같은 자리 → 도움말 · 부위 이름이 똑같은 것 → 이름에 그 글이 든 부품. 먼저 나온 것만 쓴다 */
const findByName = (want: string, nth: number | undefined) => `((want, nth) => {
  ${NAMES}
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' }
  const inner = (list) => list.filter((e) => !list.some((o) => o !== e && e.contains(o)))
  const parts = [...document.querySelectorAll('button, a[href], summary, label, input, select, textarea, [role=button], [role=link], [role=tab], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [role=option], [role=switch], [role=checkbox], [role=radio], [role=treeitem]')].filter(shown)
  const said = (e) => norm(e.innerText) === want || norm(e.getAttribute('aria-label')) === want
  const all = [...document.body.querySelectorAll('*')]
  let found = []
  for (const look of [
    () => parts.filter(said),
    () => all.filter((e) => said(e) && shown(e)),
    () => all.filter((e) => names(e).includes(want) && shown(e)),
    () => parts.filter((e) => names(e).some((n) => n.includes(want))),
  ]) if (!found.length) found = inner(look())
  const count = found.length
  if (!count) return { count }
  if (!nth && count > 1) return { count, places: found.slice(0, 12).map((e, i) => { const r = e.getBoundingClientRect(); return (i + 1) + ': ' + names(e)[0].slice(0, 60) + ' (' + Math.round(r.x + r.width / 2) + ', ' + Math.round(r.y + r.height / 2) + ')' }) }
  const e = found[(nth ?? 1) - 1]
  if (!e) return { count }
  const box = e.getBoundingClientRect()
  if (box.top < 0 || box.left < 0 || box.bottom > innerHeight || box.right > innerWidth) e.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
  const r = e.getBoundingClientRect()
  const x = (Math.max(r.left, 0) + Math.min(r.right, innerWidth)) / 2, y = (Math.max(r.top, 0) + Math.min(r.bottom, innerHeight)) / 2
  const top = document.elementFromPoint(x, y)
  return { count, x, y, covered: !top || !(e.contains(top) || top.contains(e)) }
})(${JSON.stringify(want)}, ${JSON.stringify(nth ?? null)})`

/** 그 자리에 있는 것 */
const hitAt = (x: number, y: number) => `((x, y) => {
  ${NAMES}
  const e = document.elementFromPoint(x, y)
  if (!e) return null
  const part = e.closest('button, a[href], summary, label, input, select, textarea, [role], [data-ui]')
  return { frame: /^(iframe|object|embed)$/i.test(e.tagName), off: !!e.closest(':disabled, [aria-disabled=true]'), name: (part && names(part)[0] || '').slice(0, 80) }
})(${x}, ${y})`

/** 걸음 하나를 한다. stopped = 하지 못한 까닭 (에이전트에게) */
export async function takeStep(send: Send, evaluate: Evaluate, s: AppLookStep, size: { width: number; height: number; /** 예시 앱 */ typing?: boolean }): Promise<{ name: string } | { stopped: string }> {
  if (s.type !== undefined) {
    if (!size.typing) return { stopped: 'Typing works only in the example app (example: true)' }
    if ((await evaluate('(() => { const e = document.activeElement; return !!e && (e.matches("input, textarea") || e.isContentEditable) })()')) !== true) return { stopped: 'No text box is in use. Press one in the step before' }
    await send('Input.insertText', { text: s.type })
    return { name: '' }
  }
  if (s.scroll !== undefined) {
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: s.x ?? Math.round(size.width / 2), y: s.y ?? Math.round(size.height / 2), deltaX: 0, deltaY: s.scroll })
    return { name: '' }
  }
  let x = s.x ?? 0, y = s.y ?? 0
  if (s.click !== undefined) {
    const want = s.click.replace(/\s+/g, ' ').trim(), at = await evaluate(findByName(want, s.nth)), count = Number(field(at, 'count') ?? 0), places = field(at, 'places')
    if (Array.isArray(places)) return { stopped: `${count} things are named "${want}". Give nth, or x and y: ${places.join('; ')}` }
    if (typeof field(at, 'x') !== 'number') return { stopped: count ? `There are only ${count} things named "${want}"` : `Nothing on this screen is named "${want}"` }
    if (field(at, 'covered')) return { stopped: `"${want}" is covered by something else, such as an open dialog` }
    x = Number(field(at, 'x')); y = Number(field(at, 'y'))
  }
  if (x >= size.width || y >= size.height) return { stopped: `(${x}, ${y}) is outside the ${size.width}×${size.height} window` }
  const hit = await evaluate(hitAt(x, y))
  // 틀 안은 이 창의 막기가 닿지 않는 남의 문서(작업물 · 시안의 웹 쪽)다
  if (field(hit, 'frame')) return { stopped: 'That place is inside an embedded page (a figure, mockup or web output), which is not pressed here' }
  if (field(hit, 'off')) return { stopped: `"${String(field(hit, 'name'))}" is disabled` }
  const mouse = (type: string, more: Record<string, unknown> = {}) => send('Input.dispatchMouseEvent', { type, x, y, ...more })
  await mouse('mouseMoved')
  await mouse('mousePressed', { button: 'left', buttons: 1, clickCount: 1 })
  await mouse('mouseReleased', { button: 'left', buttons: 0, clickCount: 1 })
  return { name: String(field(hit, 'name') ?? '') }
}
