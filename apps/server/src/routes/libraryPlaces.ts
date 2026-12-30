// 설정 › 라이브러리의 「저장 위치」 (명세 172): 노트와 기록은 GitHub나 이 컴퓨터, 논문 PDF는 이 컴퓨터에 연결된 클라우드(cloudPlaces.ts)나 이 컴퓨터
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/library'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { parseGitHubRepo } from '../clone.js'
import { findClouds, inCloud, inStorage, isIn, makeFolder, PAPERS_IN_CLOUD, writableRoot } from '../cloudPlaces.js'
import { parseBody, replies } from '../contract.js'
import { gitUsable } from '../git.js'
import { t } from '../i18n.js'
import { holdPushes } from '../pushHold.js'
import { WorkbenchError } from '../workbench.js'
import { remoteOf } from './google.js'
import type { RouteContext } from './context.js'

const samePlace = (a: string, b: string): boolean => isIn(a, b) && isIn(b, a)

export function registerLibraryPlaces(app: FastifyInstance, ctx: RouteContext): void {
  const { registry, account, opts } = ctx
  // 예제 모드는 진짜 홈의 클라우드와 계정 이름을 화면에 보이지 않는다
  const home = opts.home ?? (opts.sandbox ? path.join(path.dirname(opts.configDir), 'home') : os.homedir())
  // 「이 컴퓨터만」이면 에이전트와 사람의 저장은 커밋까지만 한다
  const release = holdPushes((root) => registry.librarySync === 'off' && !!registry.libraryPath && samePlace(root, registry.libraryPath))
  app.addHook('onClose', async () => { release() })

  /** 이 컴퓨터에 둔 것도 계정 동기화가 올리는가 (설치판에서 로그인했을 때, routes/account.ts) */
  const syncs = () => !!opts.bundled && !opts.sandbox && !!opts.backup && !!account.account
  const view = async (): Promise<C.LibraryPlaces> => {
    const lib = registry.libraryPath, login = account.account?.login ?? null
    const remote = lib && fs.existsSync(lib) && await gitUsable() ? await remoteOf(lib) : null
    const owner = remote ? parseGitHubRepo(remote)?.owner ?? null : null
    const canGithub = !!remote || syncs()
    const clouds = await findClouds(home), folder = registry.pdfFoldersSet[0] ?? null
    // 가장 안쪽의 것: 홈의 폴더가 다른 클라우드 안을 가리킬 수 있다
    const on = folder && clouds.filter((c) => isIn(folder, c.id)).sort((a, b) => b.id.length - a.id.length)[0]
    // 목록에서 빠진 클라우드(응답하지 않음 · 옛 연결) 안의 폴더도 끊긴 것이다
    const gone = !!folder && registry.pdfFoldersSetByUser && (!fs.existsSync(folder) || (!on && inStorage(folder, home)))
    return {
      text: { at: registry.librarySync === 'folder' ? 'folder' : registry.librarySync === 'off' || !canGithub ? 'here' : 'github', account: owner ?? login, canGithub, signedIn: !!login },
      files: { at: gone ? 'gone' : on ? on.id : 'here', folder, clouds, onGithub: syncs() },
    }
  }

  /** 새 PDF를 저장할 폴더를 목록의 맨 앞에 둔다. 있던 폴더는 지우지 않고 뒤에 남겨 계속 찾는다 */
  const putFirst = (dir: string) => {
    const before = registry.pdfFoldersSetByUser ? registry.pdfFoldersSet : registry.pdfFolders
    registry.setPdfFolders([dir, ...before.filter((f) => f !== dir)])
  }
  const pickFiles = async (at: string) => {
    const set = registry.pdfFoldersSet
    if (at === 'here') {
      const dir = set.find((f) => fs.existsSync(f) && !inCloud(f, home)) ?? registry.defaultPdfFolder(true)[0]
      if (!dir) throw new WorkbenchError(400, t('공유 라이브러리가 설정되지 않았습니다', 'No shared library is set'))
      return putFirst(dir)
    }
    const place = (await findClouds(home)).find((c) => c.id === at)
    if (!place) throw new WorkbenchError(404, t('그 클라우드가 지금 이 컴퓨터에 연결되어 있지 않습니다.', 'That cloud is not connected to this computer now.'))
    // 이미 그 클라우드의 폴더를 쓰고 있으면 새로 만들지 않는다
    const used = set.find((f) => fs.existsSync(f) && isIn(f, place.id))
    if (used) return putFirst(used)
    const root = await writableRoot(place)
    const refused = () => new WorkbenchError(409, t(`${place.name}에 폴더를 만들지 못했습니다. 맥이면 시스템 설정 › 개인정보 보호 및 보안 › 파일 및 폴더에서 이 앱에 허락하세요. 「클라우드 추가」의 「다른 폴더」로 직접 고를 수도 있습니다.`, `Could not make a folder in ${place.name}. On a Mac, allow this app under System Settings › Privacy & Security › Files and Folders. You can also choose a folder yourself with Other folder under Add cloud.`))
    const silent = () => new WorkbenchError(409, t(`${place.name}의 폴더가 응답하지 않습니다. 클라우드 앱이 켜져 있고 로그인되어 있는지 본 뒤 다시 고르세요.`, `The ${place.name} folder is not responding. Check that the cloud app is running and signed in, then choose it again.`))
    if (!root) throw refused()
    const dir = path.join(root, ...PAPERS_IN_CLOUD)
    const made = await makeFolder(dir)
    if (made !== 'ok') throw made === 'denied' ? refused() : silent()
    putFirst(dir)
  }

  app.get('/api/library/places', replies(C.LibraryPlaces), async (): Promise<C.LibraryPlaces> => view())
  app.put('/api/library/places', replies(C.LibraryPlaces), async (req): Promise<C.LibraryPlaces> => {
    const b = parseBody(C.SetLibraryPlacesBody, req.body)
    if (b.text) {
      if (registry.librarySync === 'folder') throw new WorkbenchError(409, t('동기화 폴더가 맞추는 라이브러리입니다. 여기서 바꾸지 않습니다.', 'A sync folder keeps this library in step. It is not changed here.'))
      if (b.text === 'github' && !(await view()).text.canGithub) throw new WorkbenchError(409, t('먼저 GitHub를 연결하세요.', 'Connect GitHub first.'))
      registry.setLibrarySync(b.text === 'here' ? 'off' : 'github')
    }
    if (b.files !== undefined) await pickFiles(b.files)
    return view()
  })
}
