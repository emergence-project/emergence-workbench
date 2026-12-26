// 합친 PR 하나의 한 일 (명세 133 「진행」, 12/26): 커밋에는 설명이 다 남지 않아, 줄을 펼칠 때 GitHub에서 그 PR의 설명을 읽는다. 읽기만 한다
import { prDid } from '@rw/core'
import { z } from 'zod'
import { WorkbenchError } from './workbench.js'
import { t } from './i18n.js'
import type { RepoGh } from './repoStatus.js'

const Body = z.object({ body: z.string() })

/** merged = main에 합친 PR의 번호들. 그 밖의 번호는 GitHub에 묻지 않고 null이다 */
export function didReader(gh: RepoGh | undefined, root: string, merged: () => Promise<number[]>): (number: number) => Promise<string[] | null> {
  const dids = new Map<number, Promise<string[]>>()
  return async (number) => {
    if (!gh || !(await merged()).includes(number)) return null
    const had = dids.get(number) ?? gh(root, ['pr', 'view', String(number), '--json', 'body']).then((s) => prDid(Body.parse(JSON.parse(s)).body))
      .catch(() => { throw new WorkbenchError(502, t('GitHub에서 PR 설명을 읽지 못했습니다', 'Could not read the pull request from GitHub')) })
    dids.set(number, had)
    // 읽지 못한 것은 남기지 않는다: 다음에 펼치면 다시 읽는다
    had.catch(() => dids.delete(number))
    return had
  }
}
