// 앱 열쇠가 없는 창의 그림 (서버 appKey.ts · 화면 UnlinkedDialog.tsx). 예제 앱은 열쇠를 쓰지 않으므로 거절을 지어낸 답으로 보인다.
//   app-link-lost      쓰던 브라우저가 끊김          app-link-lost-mac  맥 앱 창이 끊김
//   app-link-page      열쇠 없이 연 쪽              app-link-page-installed  설치한 앱의 그 쪽
//   phone-app-link-…   폰: 끊김(폰의 주소로 연 것처럼) · 열쇠 없이 연 쪽
import { execFileSync } from 'node:child_process'
import { serverArgs } from './boxed.mjs'

const PHONE = 'https://mac.tail0000.ts.net/'

/** 서버가 보내는 그 쪽 그대로 (appKeyPage.ts). 이 스크립트는 타입스크립트를 읽지 못해 서버와 같은 방법으로 따로 읽는다 */
export function unlinkedHtml(root, lang, service) {
  const code = `import { unlinkedPage } from './apps/server/src/appKeyPage.ts'; process.stdout.write(unlinkedPage(${JSON.stringify(lang)}, ${service}))`
  return execFileSync(process.execPath, [...serverArgs(root).slice(0, -1), '--input-type=module', '-e', code], { cwd: root, encoding: 'utf8' })
}

/**
 * 맥 앱 창에서 연 것처럼 찍는 장면은 이 주소로 연다. asMacWindow가 이 주소에서만 창의 값(desktop/src-tauri/src/main.rs)을 넣어, 다음 장면에는 남지 않는다.
 * 문서를 지어내 값을 넣으면 크롬이 그 쪽을 로컬이 아닌 곳에서 온 것으로 보고 실시간 알림의 연결을 막는다
 */
export const macWindow = (base) => `${base}?shot-mac`
/** 창을 만들 때 한 번 건다 */
export const asMacWindow = (page) => page.addInitScript(() => { if (location.search === '?shot-mac') Reflect.set(window, '__rwStandalone', false) })

/** 찍기 전에 부른다. 열 주소를 돌려준다 */
export async function seedAppLink(page, name, { base, lang, root }) {
  await page.goto('about:blank')
  if (name.includes('-page')) {
    const body = unlinkedHtml(root, lang, !name.endsWith('-installed'))
    await page.route((url) => url.pathname === '/', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body }))
    return base
  }
  const phone = name.startsWith('phone-')
  if (phone) {
    await page.routeWebSocket((url) => url.hostname === new URL(PHONE).hostname, () => {})
    await page.route(`${PHONE}**`, async (route) => {
      const { origin: _origin, referer: _referer, ...headers } = route.request().headers()
      return route.fulfill({ response: await route.fetch({ url: route.request().url().replace(PHONE, base), headers }) })
    })
  }
  await page.route(/\/api\/app-key\/page$/, (route) => route.fulfill({ status: 401, headers: { 'x-rw-unlinked': '1' }, json: { error: '' } }))
  return phone ? PHONE : name.endsWith('-mac') ? macWindow(base) : base
}

/** 지어낸 거절이 콘솔에 남기는 줄 */
export const expectedRefusal = (m) => /\/api\/app-key\/page$/.test(m.location().url ?? '') && m.text().includes('401')
