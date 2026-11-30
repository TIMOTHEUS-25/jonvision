import type { JvApi } from '../../shared/api'

declare global {
  interface Window {
    jv: JvApi
  }
}

export const api = window.jv

/** URL for a file inside the library folder. */
export function mediaUrl(rel: string): string {
  return 'jv://media/' + rel.split('/').map(encodeURIComponent).join('/')
}
