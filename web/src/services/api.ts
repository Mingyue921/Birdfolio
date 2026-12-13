import type { IdentificationResult, Observation, Session } from '../types'

const API_ROOT = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')
const STORAGE_KEY = 'birdfolio.cloud.session.v1'
const SESSION_CHANGE_EVENT = 'birdfolio:session-change'
const REQUEST_TIMEOUT_MS = 30_000

export class ApiError extends Error {
  constructor(public status: number, public code: string, public requestId = '') {
    super(code)
  }
}

export function readSession(): Session | null {
  try { return JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null') as Session | null } catch { return null }
}

export function storeSession(session: Session | null) {
  if (session) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session))
  else sessionStorage.removeItem(STORAGE_KEY)
  window.dispatchEvent(new Event(SESSION_CHANGE_EVENT))
}

export function subscribeSessionChange(listener: () => void) {
  window.addEventListener(SESSION_CHANGE_EVENT, listener)
  return () => window.removeEventListener(SESSION_CHANGE_EVENT, listener)
}

async function parseResponse<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>
  if (!response.ok) throw new ApiError(response.status, String(payload.error || `HTTP_${response.status}`), String(payload.requestId || response.headers.get('x-request-id') || ''))
  return payload as T
}

let pendingRefresh: { token: string; result: Promise<Session> } | undefined

function refreshSession(token: string) {
  if (pendingRefresh?.token === token) return pendingRefresh.result
  const result = fetch(`${API_ROOT}/auth/refresh`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken: token }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  }).then(parseResponse<Session>).then(refreshed => {
    if (readSession()?.refreshToken === token) storeSession(refreshed)
    return refreshed
  }).catch(error => {
    if (readSession()?.refreshToken === token) storeSession(null)
    throw error
  }).finally(() => {
    if (pendingRefresh?.result === result) pendingRefresh = undefined
  })
  pendingRefresh = { token, result }
  return result
}

async function fetchWithSession(url: string, init: RequestInit = {}, allowRefresh = true): Promise<Response> {
  const session = readSession()
  const headers = new Headers(init.headers)
  if (!headers.has('content-type') && init.body) headers.set('content-type', 'application/json')
  if (session?.accessToken) headers.set('authorization', `Bearer ${session.accessToken}`)
  let response: Response
  try {
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout
    response = await fetch(url, { ...init, headers, signal })
  } catch (error) {
    if (error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name)) throw new ApiError(408, 'REQUEST_TIMEOUT')
    throw error
  }
  if (response.status === 401 && allowRefresh && session?.refreshToken) {
    try {
      const current = readSession()
      const refreshed = current?.user?.id && current.user.id === session.user?.id && current.accessToken !== session.accessToken
        ? current
        : current?.refreshToken === session.refreshToken ? await refreshSession(session.refreshToken) : null
      if (refreshed && readSession()?.accessToken === refreshed.accessToken && !init.signal?.aborted) {
        return fetchWithSession(url, init, false)
      }
    } catch { return response }
  }
  return response
}

async function request<T>(path: string, init: RequestInit = {}, allowRefresh = true): Promise<T> {
  return parseResponse<T>(await fetchWithSession(`${API_ROOT}${path}`, init, allowRefresh))
}

async function observationPhoto(path: string, signal: AbortSignal) {
  // Only send the session token to the configured backend's private media route.
  if (!/^\/media\/[\w.-]+$/.test(path)) throw new Error('INVALID_MEDIA_PATH')
  const backendOrigin = new URL(API_ROOT, window.location.origin).origin
  const response = await fetchWithSession(new URL(path, backendOrigin).href, {
    signal, redirect: 'error', cache: 'no-store',
  })
  if (!response.ok) await parseResponse(response)
  if (!response.headers.get('content-type')?.startsWith('image/')) throw new Error('INVALID_IMAGE')
  return response.blob()
}

export const api = {
  health: () => request<{ ok: boolean; aiMode: string; version: string }>('/health'),
  demoSession: () => request<Session>('/auth/demo-session', { method: 'POST', body: '{}' }, false),
  observations: () => request<Observation[]>('/observations'),
  observationPhoto,
  uploadImage: (dataBase64: string) => request<{ mediaId: string }>('/media', { method: 'POST', body: JSON.stringify({ dataBase64 }) }),
  identify: (input: { mediaId: string; placeName: string; observedAt: string; habitat: string }) =>
    request<IdentificationResult>('/identify/image', { method: 'POST', body: JSON.stringify(input) }),
  confirm: (requestId: string, speciesId: string, observation: Record<string, unknown>) =>
    request<{ ok: boolean; observationId?: string }>(`/identify/${encodeURIComponent(requestId)}/confirm`, {
      method: 'POST', body: JSON.stringify({ speciesId, observation }),
    }),
}

export function friendlyApiError(error: unknown): string {
  if (!(error instanceof ApiError)) return '网络连接失败，请检查演示服务后重试。'
  const messages: Record<string, string> = {
    AUTH_REQUIRED: '演示会话已过期，请重新进入。',
    NOT_FOUND: '当前后端尚未启用比赛快捷登录。',
    QUOTA_EXCEEDED: '今日 AI 识别次数已用完。',
    REQUEST_TIMEOUT: '识别等待超过 30 秒，请稍后重试。',
    MEDIA_REQUIRED: '照片尚未成功上传。',
    INVALID_IMAGE: '图片格式无效，请选择 JPEG、PNG 或 WebP。',
    PROVIDER_UNAVAILABLE: '华为云视觉服务暂不可用。',
    DEPENDENCY_UNAVAILABLE: '演示服务依赖暂不可用，请稍后重试。',
  }
  const detail = messages[error.code] || `请求失败：${error.code}`
  return error.requestId ? `${detail}（请求 ${error.requestId}）` : detail
}
