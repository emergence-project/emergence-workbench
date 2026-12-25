// 숨은 공용 부품 알림 (12/14, 할 일 94 「새로 생기지 않게」): 화면 파일이 내보낸 컴포넌트를 다른 화면 파일 셋 이상이 쓰면
// 공용 부품인데 parts/ 밖에 숨은 것이다. 같은 이름의 컴포넌트가 두 파일에 있으면 같은 모양을 두 번 짠 것일 수 있다.
// 처음에는 막지 않고 수만 알린다(.agents/notes/2026-12-13-hidden-shared-parts.md 「순서와 방법」). 목록은 HIDDEN_PARTS_ALL=1.
// 부품으로 옮기지 않기로 한 것(화면 쪽 카드 · 화면 틀 · 확장의 것)은 KEEP에 까닭과 함께 적는다.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const SRC = path.join(root, 'apps/web/src')

/** 옮기지 않기로 한 것: 이름 → 까닭 (위 노트 2절) @type {Record<string, string>} */
export const KEEP = {
  DocCard: '그림 · PDF 미리 보기를 스스로 받아 오는 화면 쪽 카드 (12/13)',
  CardImage: '그림 · PDF 미리 보기를 스스로 받아 오는 화면 쪽 카드 (12/13)',
  SideResize: '화면 틀(sideWidth.tsx)의 것 (12/13)',
  Avatar: '사람 확장(network/)의 것 (12/13)',
}

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(d, e.name)
  return e.isDirectory() ? walk(p) : [p]
})

/**
 * @param {Record<string, string>} files
 * @param {Record<string, string>} [keep]
 * files: { path → 글 }. 돌려주는 것:
 * shared — parts/ 밖에서 내보내고 다른 파일 셋 이상이 <이름>으로 쓰는 컴포넌트, same — 두 파일 이상에 정의된 같은 이름
 */
export function hiddenParts(files, keep = KEEP) {
  const screens = Object.keys(files).filter((f) => !f.split(/[\\/]/).includes('parts'))
  const shared = []
  for (const f of screens) {
    // export function X( · export const X = (12/25 검토: const 꼴도 센다)
    for (const m of (files[f] ?? '').matchAll(/export (?:function ([A-Z]\w*)\s*[(<]|const ([A-Z]\w*)\s*[=:])/g)) {
      const name = m[1] ?? m[2] ?? ''
      if (Object.hasOwn(keep, name)) continue
      // 쓰는 파일 = <이름>을 쓰고 그 이름을 가져오는 파일 (12/25 검토: 제 것을 같은 이름으로 정의한 파일을 세지 않음)
      const use = new RegExp(`<${name}[\\s/>]`), imported = new RegExp(`^import[^;]*\\b${name}\\b[^;]*from`, 'm')
      const users = Object.keys(files).filter((g) => g !== f && use.test(files[g] ?? '') && imported.test(files[g] ?? ''))
      if (users.length >= 3) shared.push({ name, file: f, users: users.length })
    }
  }
  /** @type {Map<string, string[]>} */
  const defs = new Map()
  for (const f of Object.keys(files)) for (const m of (files[f] ?? '').matchAll(/^(?:export )?function ([A-Z]\w+)\s*[(<]/gm)) { const n = m[1] ?? ''; defs.set(n, [...new Set([...defs.get(n) ?? [], f])]) }
  const same = [...defs].filter(([name, fs_]) => fs_.length > 1 && !Object.hasOwn(keep, name)).map(([name, fs_]) => ({ name, files: fs_ }))
  return { shared: shared.sort((a, b) => b.users - a.users), same }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  // 알림만 하는 검사라 읽기 오류로도 pnpm test를 멈추지 않는다
  try {
    // 읽지 못한 파일은 빼고 센다
    const read = (f) => { try { return fs.readFileSync(f, 'utf8') } catch { console.log(`경고: 읽지 못함 ${f}`); return '' } }
    const files = Object.fromEntries(walk(SRC).filter((f) => /\.tsx$/.test(f) && !/\.test\./.test(f)).map((f) => [path.relative(SRC, f), read(f)]))
    const { shared, same } = hiddenParts(files)
    const all = process.env.HIDDEN_PARTS_ALL === '1'
    if (!shared.length && !same.length) console.log('숨은 공용 부품 없음')
    else {
      console.log(`경고: 숨은 공용 부품 후보 ${shared.length}개(화면 파일 셋 이상이 씀) · 같은 이름 컴포넌트 ${same.length}개. 실패는 아니다. parts/로 옮기거나 KEEP에 까닭을 적는다${all ? '' : '. 목록은 HIDDEN_PARTS_ALL=1'}`)
      if (all) {
        for (const s of shared) console.log(`  ${s.users}곳  ${s.name}  (${s.file})`)
        for (const s of same) console.log(`  같은 이름  ${s.name}  (${s.files.join(', ')})`)
      }
    }
  } catch (e) { console.log(`경고: 숨은 공용 부품 검사를 하지 못했습니다: ${e instanceof Error ? e.message : e}`) }
}
