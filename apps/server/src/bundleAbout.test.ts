import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parse } from 'yaml'
import { expect, it, onTestFinished } from 'vitest'
import { aboutIndexProblems, parseAboutIndex } from '@rw/core/contract/aboutIndex'
import { readAboutEntries } from './aboutFiles.js'
import { agentEnvironment, guideDocs } from './agentEnvironments.js'
import { appFile } from './agentPaths.js'

it('묶은 앱에 소개 절과 쪽 목록이 저장소와 똑같이 들어가고, 받는 지침이 그 절을 찾는다 (명세 133)', async () => {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-bundle-about-'))
  onTestFinished(() => fs.rmSync(app, { recursive: true, force: true }))
  const { copyAbout } = await import(pathToFileURL(appFile('scripts/bundle-about.mjs')).href)
  copyAbout(appFile(''), app)
  // 지침 정본의 고정 사본은 bundle-app.mjs가 폴더째 넣는다: 원칙 절의 source:가 이것을 읽는다
  fs.cpSync(appFile('app-guide'), path.join(app, 'app-guide'), { recursive: true })
  fs.copyFileSync(appFile('AGENTS.md'), path.join(app, 'AGENTS.md'))
  fs.cpSync(appFile('.agents'), path.join(app, '.agents'), { recursive: true, filter: (f) => !fs.lstatSync(f).isSymbolicLink() })
  const here = readAboutEntries()
  const bundled = readAboutEntries(app)
  expect(bundled.errors).toEqual([])
  expect(bundled).toEqual(here)
  const index = parseAboutIndex(parse(fs.readFileSync(path.join(app, 'docs/about/index.yaml'), 'utf8')))
  expect(aboutIndexProblems(index, bundled.entries.map((e) => e.key))).toEqual([])
  // 앱 문서의 「에이전트 지침」도 저장소와 같다: 상자와 그 짝인 소개 절, 환경마다 받는 글
  expect(guideDocs(app)).toEqual(guideDocs())
  for (const id of ['central', 'app'] as const) expect((await agentEnvironment(id, { root: app, boxed: false, appBoxed: false })).texts).toEqual((await agentEnvironment(id, { boxed: false, appBoxed: false })).texts)
})
