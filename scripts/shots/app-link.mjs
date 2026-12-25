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

/** 화면이 맥 앱 창에서 열린 것처럼 한다 (desktop/src-tauri/src/main.rs가 넣는 값) */
export const asMacWindow = (page) => page.route((url) => url.pathname === '/', async (route) => {
  const res = await route.fetch()
  return route.fulfill({ response: res, body: (await res.text()).replace('<head>', '<head><script>window.__rwStandalone = false</script>') })
})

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
  if (name.endsWith('-mac')) await asMacWindow(page)
  await page.route(/\/api\/app-key\/page$/, (route) => route.fulfill({ status: 401, headers: { 'x-rw-unlinked': '1' }, json: { error: '' } }))
  return phone ? PHONE : base
}

/** 지어낸 거절이 콘솔에 남기는 줄 */
export const expectedRefusal = (m) => /\/api\/app-key\/page$/.test(m.location().url ?? '') && m.text().includes('401')
