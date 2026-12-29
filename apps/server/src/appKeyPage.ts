/**
 * 열쇠 없이 화면을 연 브라우저가 받는 쪽 (appKey.ts, 401). 다시 잇는 법만 적은 정해진 글이다.
 * 격리 안의 명령도 이 쪽을 받는다: 열쇠 · 번호 · 경로 · 버전 · 설정 값을 넣지 않고, 요청에서 온 글도 넣지 않는다. 스크립트도 없다.
 * 이 파일은 아무것도 불러오지 않는다: 화면 그림(scripts/shots)이 이 파일만 읽어 그린다.
 */
export type PageLang = 'ko' | 'en'
/** none = 열쇠가 없음, used = 한 번 쓰는 주소를 다시 엶, wrong = 열쇠가 맞지 않음 */
export type PageWhy = 'none' | 'used' | 'wrong'

/** 이 쪽의 응답 머리: 스크립트도 바깥 자료도 없다 */
export const PAGE_CSP = "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"

/** 브라우저가 알려 주는 말로 고른다 (화면의 i18n.ts resolveLang과 같은 규칙: 한국어가 들어 있으면 한국어). 알려 주지 않으면 undefined */
export function browserLang(accept: string | undefined): PageLang | undefined {
  return accept ? (/(^|,)\s*ko\b/i.test(accept) ? 'ko' : 'en') : undefined
}

const cmd = (text: string) => `<pre><code>${text}</code></pre>`

/** service: 저장소에서 서비스로 도는 앱(KeyMode.keep). 아니면 설치한 앱이라 명령을 적지 않는다 */
export function unlinkedPage(lang: PageLang, service: boolean, why: PageWhy = 'none'): string {
  const t = (ko: string, en: string) => (lang === 'ko' ? ko : en)
  const title = t('앱과 연결되지 않았습니다', 'Not connected to the app')
  const lead = why === 'used' ? t('이미 썼거나 10분이 지난 주소입니다.', 'This address was already used or is older than 10 minutes.')
    : why === 'wrong' ? t('앱 열쇠가 맞지 않습니다.', 'The app key does not match.')
    : t('이 창에는 앱 열쇠가 없습니다.', 'This window has no app key.')
  const how = service ? `
<p>${t('연 곳에 맞는 방법으로 다시 연결하세요.', 'Reconnect in the way that fits where you opened this.')}</p>
<h2>${t('이 컴퓨터의 브라우저', 'Browser on this computer')}</h2>
<p>${t('터미널을 열고 앱 폴더에서 실행하세요. 기본 브라우저가 열립니다.', 'Open a terminal and run this in the app folder. The default browser opens.')}</p>
${cmd('pnpm app:open')}
<p>${t('크롬이나 크롬에 설치한 앱은 이 명령을 쓰세요.', 'For Chrome or an app installed from Chrome, use this command.')}</p>
${cmd('pnpm app:open:chrome')}
<h2>${t('맥 앱 창', 'Mac app window')}</h2>
<p>${t('앱을 종료하고(⌘Q) 앱 아이콘으로 다시 여세요. 그래도 이 글이 보이면 옛 앱입니다. 앱 폴더에서 새로 만들거나, 위 명령으로 브라우저에서 여세요.', 'Quit the app (⌘Q) and open it again from the app icon. If you still see this page, the app is an old one. Rebuild it in the app folder, or open the app in a browser with a command above.')}</p>
${cmd('pnpm desktop:build')}
<h2>${t('폰과 다른 기기', 'Phones and other devices')}</h2>
<p>${t('앱이 도는 컴퓨터의 설정 › 여러 기기로 쓰기의 「폰에서 보기」에서 QR을 찍으세요.', 'Scan the QR code in Settings › Use on several devices › On your phone on the computer the app runs on.')}</p>`
    : `
<p>${t('Emergence Workbench 앱을 종료했다가 다시 여세요.', 'Quit the Emergence Workbench app and open it again.')}</p>`
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
:root { color-scheme: light dark; --bg: #ffffff; --text: #0d0d0d; --sunken: #f4f4f3; }
@media (prefers-color-scheme: dark) { :root { --bg: #2b2b2a; --text: #ececea; --sunken: #1f1f1e; } }
body { box-sizing: border-box; max-width: 560px; margin: 0 auto; padding: 8vh 20px 40px; background: var(--bg); color: var(--text); font: 15px/1.6 -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Segoe UI", sans-serif; word-break: keep-all; overflow-wrap: anywhere; }
h1 { font-size: 20px; margin: 0 0 12px; }
h2 { font-size: 15px; margin: 28px 0 4px; }
p { margin: 0 0 8px; }
pre { margin: 0 0 12px; padding: 8px 12px; border-radius: 8px; background: var(--sunken); white-space: pre-wrap; -webkit-user-select: all; user-select: all; }
code { font: 13px/1.6 Menlo, Consolas, monospace; }
</style>
</head>
<body data-ui="앱 연결 안내 쪽">
<h1>${title}</h1>
<p>${lead}</p>${how}
</body>
</html>
`
}
