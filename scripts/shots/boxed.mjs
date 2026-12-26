// What pnpm shots does differently inside a shell sandbox (macOS Seatbelt · bubblewrap, spec 58).
//   The sandbox blocks the unix socket of the tsx launcher, the system file watcher, and Chrome's helper processes.
//   So the server starts with `node --import tsx` everywhere, and inside the sandbox it polls files and the browser is the headless shell in one process.
//   One process cannot open a second browser context: shots.mjs starts the browser again for each group of screens,
//   and the checks of pnpm test:browser start one for each case (caseBrowser).
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

/** The sandbox runtime of Claude Code and the Agent SDK sets SANDBOX_RUNTIME=1 for the commands it runs */
export const isBoxed = (env = process.env) => env.SANDBOX_RUNTIME === '1'

/** Arguments for node that run the TypeScript server without the tsx launcher */
export function serverArgs(root) {
  const tsx = createRequire(path.join(root, 'apps/server/package.json')).resolve('tsx')
  return ['--import', pathToFileURL(tsx).href, 'apps/server/src/server.ts']
}

/**
 * The module path the tsx launcher sets. Without it the server does not find the Claude Code of the Agent SDK
 * and shows Claude as not installed, so the model menu has no Claude models.
 */
export const launcherEnv = (root, env = process.env) => ({
  NODE_PATH: [path.join(root, 'node_modules/.pnpm/node_modules'), env.NODE_PATH].filter(Boolean).join(path.delimiter),
})

/** Environment the server needs inside the sandbox */
export const boxedServerEnv = (boxed) => (boxed ? { CHOKIDAR_USEPOLLING: '1' } : {})

const cacheDir = (env, platform, home) => env.PLAYWRIGHT_BROWSERS_PATH
  || (platform === 'darwin' ? path.join(home, 'Library/Caches/ms-playwright') : path.join(home, '.cache/ms-playwright'))

/** The newest installed headless shell, or null. Playwright asks for one exact build; an older build draws these screens too */
export function headlessShell({ env = process.env, platform = process.platform, home = os.homedir() } = {}) {
  const dir = cacheDir(env, platform, home)
  const builds = (fs.existsSync(dir) ? fs.readdirSync(dir) : [])
    .map((name) => ({ name, n: Number(/^chromium_headless_shell-(\d+)$/.exec(name)?.[1]) }))
    .filter((x) => x.n).sort((a, b) => b.n - a.n)
  for (const { name } of builds) {
    for (const sub of fs.readdirSync(path.join(dir, name))) {
      for (const file of ['chrome-headless-shell', 'headless_shell']) {
        const at = path.join(dir, name, sub, file)
        if (fs.existsSync(at)) return at
      }
    }
  }
  return null
}

/** Chromium launch options. Inside the sandbox CHROMIUM_PATH is used only when it is a headless shell: the Chrome app does not start there */
export function chromiumLaunch(args, { boxed = isBoxed(), env = process.env, find = headlessShell } = {}) {
  if (!boxed) return { ...(env.CHROMIUM_PATH && { executablePath: env.CHROMIUM_PATH }), args }
  const given = env.CHROMIUM_PATH && /headless[-_]shell$/.test(env.CHROMIUM_PATH) ? env.CHROMIUM_PATH : null
  const executablePath = given ?? find({ env })
  if (!executablePath) throw new Error('격리 안에서는 크롬 헤드리스 셸로 찍습니다. 격리 밖의 터미널에서 한 번 받으세요: pnpm exec playwright-core install chromium-headless-shell')
  return { executablePath, args: [...args, '--single-process', '--no-zygote', '--no-sandbox'] }
}

/**
 * The browser of a check that opens one context per case. Outside the sandbox it is one shared browser.
 * Inside, where a browser holds only one context, each newContext starts a browser that closes with its context.
 * @param {Pick<import('playwright-core').BrowserType, 'launch'>} chromium
 * @returns {Promise<Pick<import('playwright-core').Browser, 'newContext' | 'close'>>}
 */
export async function caseBrowser(chromium, { boxed = isBoxed(), options = chromiumLaunch([], { boxed }) } = {}) {
  if (!boxed) return chromium.launch(options)
  const open = new Set()
  return {
    newContext: async (contextOptions) => {
      const browser = await chromium.launch(options)
      open.add(browser)
      const context = await browser.newContext(contextOptions)
      context.once('close', () => { open.delete(browser); void browser.close().catch(() => {}) })
      return context
    },
    close: async () => { await Promise.all([...open].map((browser) => browser.close())) },
  }
}
