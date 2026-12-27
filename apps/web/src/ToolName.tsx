/** 도구 이름 (12/27 시안 A): 하는 일을 화면 말로 적고, 코드 이름은 가리키면 보인다. 이름표에 없는 도구는 코드 이름 그대로 */
import { toolCode, toolLabel } from '@rw/core'
import { t } from './i18n'

export function toolName(tool: string): string {
  const n = toolLabel(tool)
  return n ? t(n.ko, n.en) : toolCode(tool)
}

export function ToolName({ tool, className = 'ac-tool' }: { tool: string; className?: string }) {
  return <span className={`${className}${toolLabel(tool) ? '' : ' mono'}`} title={toolCode(tool)}>{toolName(tool)}</span>
}
