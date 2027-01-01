// Keep the input registry independent of plugins that render editors.
import { useQuery } from '@tanstack/react-query'
import { qk, queryClient } from '../queries'
import { pluginsCalls } from '../api/plugins'
export { record, type Caption } from './dictation/record'

export const onLocalMac = () => typeof window !== 'undefined' && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(location.origin)
  && window.top === window && /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints < 2

export function useDictationEnabled() {
  const local = onLocalMac()
  const q = useQuery({ queryKey: qk.plugins, queryFn: pluginsCalls.plugins, staleTime: Infinity, enabled: local }, queryClient)
  return local && q.data?.plugins.some(p => p.id === 'dictation' && p.installed) === true
}
