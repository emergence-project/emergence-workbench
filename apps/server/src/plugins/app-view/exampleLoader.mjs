/**
 * 예시 앱의 서버를 TypeScript 소스 그대로 켠다 (example.ts가 node --import로 준다).
 * 도는 앱이 쓰는 tsx는 esbuild라는 프로그램을 따로 띄우는데, 예시 앱의 격리는 node와 git만 띄우게 한다. 격리를 넓히지 않으려고 이 프로세스 안에서 typescript로 바꾼다.
 * Node에 든 변환(stripTypeScriptTypes)은 쓰지 않는다: Node 22가 모르는 문법(await using)을 낮춰 주지 못한다.
 */
import fs from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const compilerOptions = { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, verbatimModuleSyntax: true }

registerHooks({
  // 소스는 './a.js'나 './a'로 적고 파일은 a.ts다
  resolve(spec, context, next) {
    if (/^\.{1,2}\//.test(spec) && context.parentURL?.endsWith('.ts')) {
      const file = new URL(`${spec.replace(/\.js$/, '')}.ts`, context.parentURL)
      if (fs.existsSync(file)) return next(file.href, context)
    }
    return next(spec, context)
  },
  load(url, context, next) {
    if (!url.startsWith('file:') || !url.endsWith('.ts')) return next(url, context)
    const fileName = fileURLToPath(url)
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(fs.readFileSync(fileName, 'utf8'), { compilerOptions, fileName }).outputText }
  },
})
