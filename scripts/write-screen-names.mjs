// pnpm names:about — 이름 사전 docs/names.yaml의 화면 요소 이름(kind: screen)으로 소개 › 화면 요소 이름 절의 본문을 다시 쓴다 (12/12 할 일 9).
// 머리(front matter)는 그대로 둔다. 사전을 고친 뒤 돌린다. 본문이 사전과 다르면 서버 시험(names.test.ts)이 실패한다.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { tsxApi } from './ci/tsx-api.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const { tsImport } = await tsxApi()
const { readNames, screenNamesBody, SCREEN_NAMES_FILE } = await tsImport('../apps/server/src/names.ts', { parentURL: import.meta.url, tsconfig: false })
const dict = readNames(root)
if (!dict) throw new Error('docs/names.yaml이 없다')
const file = path.join(root, SCREEN_NAMES_FILE)
const text = fs.readFileSync(file, 'utf8')
const end = text.indexOf('\n---\n', 4)
if (!text.startsWith('---\n') || end < 0) throw new Error(`${SCREEN_NAMES_FILE}: 머리(---)를 찾지 못했다`)
const next = text.slice(0, end + 5) + screenNamesBody(dict)
if (next === text) console.log(`${SCREEN_NAMES_FILE}: 이미 사전과 같다`)
else { fs.writeFileSync(file, next); console.log(`${SCREEN_NAMES_FILE}: 사전으로 다시 썼다`) }
