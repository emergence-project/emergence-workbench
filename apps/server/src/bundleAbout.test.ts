import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parse } from 'yaml'
import { expect, it, onTestFinished } from 'vitest'
import { aboutIndexProblems, parseAboutIndex } from '@rw/core/contract/aboutIndex'
import { readAboutEntries } from './aboutFiles.js'
import { guideSkills } from './agentGuide.js'
import { appFile } from './agentPaths.js'

it('묶은 앱에 소개 절과 쪽 목록이 저장소와 똑같이 들어가고, 받는 지침이 그 절을 찾는다 (명세 133)', async () => {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-bundle-about-'))
  onTestFinished(() => fs.rmSync(app, { recursive: true, force: true }))
  const { copyAbout } = await import(pathToFileURL(appFile('scripts/bundle-about.mjs')).href)
  copyAbout(appFile(''), app)
  // 지침 정본의 고정 사본은 bundle-app.mjs가 폴더째 넣는다: 원칙 절의 source:가 이것을 읽는다
  fs.cpSync(appFile('app-guide'), path.join(app, 'app-guide'), { recursive: true })
  const here = readAboutEntries()
  const bundled = readAboutEntries(app)
  expect(bundled.errors).toEqual([])
  expect(bundled).toEqual(here)
  const index = parseAboutIndex(parse(fs.readFileSync(path.join(app, 'docs/about/index.yaml'), 'utf8')))
  expect(aboutIndexProblems(index, bundled.entries.map((e) => e.key))).toEqual([])
  expect(guideSkills('app', undefined, app)).toEqual(guideSkills('app'))
})
