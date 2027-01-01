// 앱에 든 Claude Code(Agent SDK)를 새 버전으로 올린다: pnpm claude:update [버전] (버전이 없으면 npm의 최신)
// 대화의 모델 목록은 Claude Code의 버전이 정한다. 컴퓨터에 깐 claude가 없거나 옛것이면 앱에 든 것을 쓰므로, 새 모델이 나오면 이것도 올린다.
// pnpm install을 돌릴 수 없는 곳(격리된 대화)에서도 되게 package.json과 pnpm-lock.yaml의 버전 · 해시만 고친다. 설치는 그 뒤의 pnpm install이 한다.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const NAME = '@anthropic-ai/claude-agent-sdk'
const VERSION = /^\d+\.\d+\.\d+$/
const same = (a, b) => JSON.stringify(Object.entries(a ?? {}).sort()) === JSON.stringify(Object.entries(b ?? {}).sort())

/**
 * 두 파일의 글을 새 버전으로 바꾼다. before · after = npm이 알려 준 두 버전의 정보, integrity = 플랫폼 패키지까지의 새 해시.
 * 딸린 패키지가 달라졌으면 글만 바꿔서는 맞지 않으니 던진다
 */
export function bump({ pkg, lock, before, after, integrity }) {
  const from = before.version, to = after.version
  if (!same(before.dependencies, after.dependencies) || !same(before.peerDependencies, after.peerDependencies)
    || !same(Object.keys(before.optionalDependencies ?? {}), Object.keys(after.optionalDependencies ?? {})))
    throw new Error(`${from} → ${to}: 딸린 패키지가 달라졌습니다. pnpm --filter @rw/server add ${NAME}@${to} 로 올리세요`)
  const out = []
  let seen = 0, current
  for (const line of lock.split('\n')) {
    const head = /^ {2}'(@anthropic-ai\/claude-agent-sdk[a-z0-9-]*)@/.exec(line)
    if (/^ {2}\S/.test(line) || /^\S/.test(line)) current = head?.[1]
    let next = line.includes(NAME) || /^ {8}(specifier|version): /.test(line) && out.some((l, i) => i >= out.length - 2 && l.trim() === `'${NAME}':`) ? line.replaceAll(from, to) : line
    if (current && /^ {4}resolution: \{integrity: /.test(line)) {
      const hash = integrity[current]
      if (!hash) throw new Error(`${current}@${to}의 해시가 없습니다`)
      next = line.replace(/integrity: [^,}]+/, `integrity: ${hash}`)
      seen++
    } else if (current === NAME && /^ {4}engines: /.test(line) && after.engines?.node) next = `    engines: {node: '${after.engines.node}'}`
    out.push(next)
  }
  const want = 1 + Object.keys(after.optionalDependencies ?? {}).length
  if (seen !== want) throw new Error(`pnpm-lock.yaml에서 해시 ${want}개 가운데 ${seen}개만 찾았습니다`)
  const newPkg = pkg.replace(`"${NAME}": "${from}"`, `"${NAME}": "${to}"`)
  if (newPkg === pkg) throw new Error(`package.json에서 ${NAME} ${from}을 찾지 못했습니다`)
  return { pkg: newPkg, lock: out.join('\n') }
}

async function main(asked) {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
  const pkgFile = path.join(root, 'apps/server/package.json'), lockFile = path.join(root, 'pnpm-lock.yaml')
  const info = async (name, v) => {
    const r = await fetch(`https://registry.npmjs.org/${name}/${v}`)
    if (!r.ok) throw new Error(`${name}@${v}: HTTP ${r.status}`)
    return r.json()
  }
  const pkg = fs.readFileSync(pkgFile, 'utf8'), from = JSON.parse(pkg).dependencies[NAME]
  if (asked && !VERSION.test(asked)) throw new Error('쓰는 법: pnpm claude:update [0.3.358]')
  const after = await info(NAME, asked ?? 'latest')
  if (after.version === from) return console.log(`이미 ${from}입니다 (Claude Code ${after.claudeCodeVersion})`)
  const names = Object.keys(after.optionalDependencies ?? {})
  const parts = await Promise.all(names.map((n) => info(n, after.version)))
  const integrity = Object.fromEntries([after, ...parts].map((x) => [x.name, x.dist.integrity]))
  const got = bump({ pkg, lock: fs.readFileSync(lockFile, 'utf8'), before: await info(NAME, from), after, integrity })
  fs.writeFileSync(pkgFile, got.pkg)
  fs.writeFileSync(lockFile, got.lock)
  console.log(`${from} → ${after.version} (Claude Code ${after.claudeCodeVersion}). 이제 pnpm install을 돌리세요`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main(process.argv[2]).catch((e) => { console.error(e.message); process.exitCode = 1 })
