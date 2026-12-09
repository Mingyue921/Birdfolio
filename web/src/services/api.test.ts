import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError, friendlyApiError, readSession, storeSession } from './api'

describe('API session safety', () => {
  afterEach(() => {
    sessionStorage.clear()
    vi.unstubAllGlobals()
  })

  it('clears the local session when token refresh fails', async () => {
    storeSession({ accessToken: 'expired', refreshToken: 'invalid' })
    const changed = vi.fn()
    window.addEventListener('birdfolio:session-change', changed)
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'AUTH_REQUIRED' }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'INVALID_REFRESH_TOKEN' }), { status: 401 })))

    await expect(api.observations()).rejects.toMatchObject({ status: 401, code: 'AUTH_REQUIRED' })
    expect(readSession()).toBeNull()
    expect(changed).toHaveBeenCalled()
  })

  it('keeps generic network failures free of internal details', () => {
    expect(friendlyApiError(new Error('socket details'))).toBe('网络连接失败，请检查演示服务后重试。')
    expect(friendlyApiError(new ApiError(408, 'REQUEST_TIMEOUT'))).toBe('识别等待超过 30 秒，请稍后重试。')
  })
})
