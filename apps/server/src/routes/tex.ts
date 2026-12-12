// TeX 찾기와 빠진 꾸러미 설치 (설정 › LaTeX 맨 위 「TeX」 절, 명세 84). 설치는 사용자가 화면에서 누를 때만 한다
import fs from 'node:fs'
import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/tex'
import { replies } from '../contract.js'
import { LATEX_FILES_DIR, templateFilePath } from '../latexFiles.js'
import { addTinyTexToProcessPath, processTexEnv, TexInstaller, texUses } from '../texTools.js'
import type { RouteContext } from './context.js'

const read = (file: string | null) => { try { return file ? fs.readFileSync(file, 'utf8') : null } catch { return null } }

export function registerTex(app: FastifyInstance, ctx: RouteContext): void {
  // 설치판 서버의 PATH에는 TinyTeX가 없다: 시작할 때 더한다 (컴파일 · 계정 › TeX 줄도 찾는다)
  addTinyTexToProcessPath()
  const installer = new TexInstaller({
    env: processTexEnv,
    uses: () => texUses({
      templates: ctx.registry.latexTemplates,
      readFile: (name) => read(templateFilePath(name)),
      noteStyle: read(path.join(LATEX_FILES_DIR, 'rw-research-note.sty')) ?? '',
    }),
    onPathChange: addTinyTexToProcessPath,
  })
  app.get('/api/tex', replies(C.TexStatus), async (): Promise<C.TexStatus> => {
    // 그새 사용자가 TinyTeX를 깔았을 수 있다
    addTinyTexToProcessPath()
    return installer.status()
  })
  app.post('/api/tex/install', replies(C.TexStatus), async (): Promise<C.TexStatus> => {
    await installer.start()
    return installer.status()
  })
}
