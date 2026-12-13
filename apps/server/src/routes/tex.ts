// TeX 찾기 · 설치된 꾸러미 목록 · 누락 설치 (설정 › LaTeX 「TeX」 절과 서식을 쓸 때 묻는 줄, 명세 84). 설치는 사용자가 화면에서 누를 때만 한다
import fs from 'node:fs'
import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/tex'
import { parseBody, replies } from '../contract.js'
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
  app.get('/api/tex/packages', replies(C.TexPackages), async (): Promise<C.TexPackages> => {
    addTinyTexToProcessPath()
    return installer.packages()
  })
  app.post('/api/tex/install', replies(C.TexStatus), async (request): Promise<C.TexStatus> => {
    await installer.start(parseBody(C.TexInstallRequest, request.body ?? {}))
    return installer.status()
  })
}
