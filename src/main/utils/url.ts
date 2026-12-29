import { isHttpUrl } from '../../shared/url'

/** Allow only http(s) URLs to open in the system browser. */
export function isSafeExternalUrl(value: string): boolean {
  return isHttpUrl(value)
}

/** Renderer pages this app is allowed to load. */
export function isAllowedAppUrl(value: string, devServerUrl?: string): boolean {
  if (!value) return false
  if (devServerUrl && value.startsWith(devServerUrl)) return true
  if (!value.startsWith('file://')) return false
  const normalized = value.replace(/\\/g, '/').toLowerCase()
  return normalized.endsWith('/renderer/index.html') || normalized.includes('/renderer/index.html?')
}
