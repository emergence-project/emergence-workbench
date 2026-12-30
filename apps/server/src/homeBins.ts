// 홈 폴더 안에 CLI가 깔리는 흔한 자리. 백그라운드 서비스의 PATH에는 터미널이 더하는 폴더가 없을 수 있어 앱이 직접 본다 (agentKinds.ts · codexCli.ts)
import fs from 'node:fs'
import path from 'node:path'

export const homeBins = (home: string): string[] => ['.npm-global/bin', '.local/share/pnpm', 'Library/pnpm', '.volta/bin', '.bun/bin', '.local/bin', '.opencode/bin', '.grok/bin'].map((d) => path.join(home, d))

/** nvm이 깐 Node마다의 전역 폴더, 새 Node부터 */
export function nvmBins(home: string): string[] {
  const root = path.join(home, '.nvm/versions/node')
  try { return fs.readdirSync(root).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })).map((v) => path.join(root, v, 'bin')) } catch { return [] }
}
