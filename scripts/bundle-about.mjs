// 내려받는 앱에 소개를 넣는다 (bundle-app.mjs가 부르고, apps/server/src/bundleAbout.test.ts가 확인한다).
// 절 파일(docs/about/<쪽>/<절>.md, 원칙 쪽만 apps/web/src/about/principles/)과 쪽 목록 docs/about/index.yaml을 저장소와 같은 자리에 둔다.
import fs from 'node:fs'
import path from 'node:path'

/** root: 앱 저장소, app: 묶는 폴더 */
export function copyAbout(root, app) {
  const put = (rel) => {
    fs.mkdirSync(path.dirname(path.join(app, rel)), { recursive: true })
    fs.copyFileSync(path.join(root, rel), path.join(app, rel))
  }
  put('docs/about/index.yaml')
  for (const dir of ['docs/about', 'apps/web/src/about']) {
    for (const d of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      if (!d.isDirectory() || d.name === 'prs') continue
      for (const f of fs.readdirSync(path.join(root, dir, d.name))) if (f.endsWith('.md')) put(`${dir}/${d.name}/${f}`)
    }
  }
}
