import { expect, test, type Page } from '@playwright/test'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')

async function mockDemoApi(page: Page) {
  const observations: Record<string, unknown>[] = []
  let confirmed = false
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/auth/demo-session') return route.fulfill({ json: { accessToken: 'demo-access', refreshToken: 'demo-refresh', user: { id: 'demo-user' } } })
    if (path === '/api/media') return route.fulfill({ json: { mediaId: 'media-1' } })
    if (path === '/api/identify/image') {
      await new Promise(resolve => setTimeout(resolve, 80))
      return route.fulfill({ json: {
        requestId: 'identify-1', mediaId: 'media-1', status: 'provider_success', mode: 'provider', provider: 'Huawei Cloud MaaS', elapsedMs: 860,
        candidates: [
          { speciesId: 'egret', name: '白鹭', scientificName: 'Egretta garzetta', modelScore: 0.92, contextScore: 0.81, finalScore: 0.88, reasons: ['白色羽毛', '黑色长喙', '湿地环境'] },
          { speciesId: 'heron', name: '苍鹭', scientificName: 'Ardea cinerea', modelScore: 0.68, contextScore: 0.72, finalScore: 0.69, reasons: ['长颈', '涉禽体态'] },
          { speciesId: 'ibis', name: '白琵鹭', scientificName: 'Platalea leucorodia', modelScore: 0.42, contextScore: 0.65, finalScore: 0.49, reasons: ['白色涉禽'] },
        ],
      } })
    }
    if (path === '/api/identify/identify-1/confirm') {
      confirmed = true
      observations.push({ id: 'observation-1', speciesId: 'egret', speciesName: '白鹭', observedAt: '2026-11-17T10:00:00.000Z', placeName: '福州', habitat: '湿地', fuzzyLocation: true, imageUrl: '/media/media-observation-1.png' })
      return route.fulfill({ json: { ok: true, observationId: 'observation-1' } })
    }
    if (path === '/api/observations') return route.fulfill({ json: observations })
    return route.fulfill({ status: 404, json: { error: 'NOT_FOUND' } })
  })
  return { isConfirmed: () => confirmed }
}

test('competition demo completes the confirmed observation workflow', async ({ page }) => {
  const demo = await mockDemoApi(page)
  let mediaRequests = 0
  await page.route('**/media/media-observation-1.png', route => {
    if (route.request().headers().authorization !== 'Bearer demo-access') return route.fulfill({ status: 401 })
    mediaRequests++
    if (mediaRequests === 1) return route.fulfill({ status: 503 })
    return route.fulfill({ contentType: 'image/png', body: png })
  })
  await page.goto('/identify')
  await expect(page.getByText(/确认之前.*不会创建观察记录/)).toBeVisible()
  await page.locator('input[type="file"]').setInputFiles({ name: 'owned-test.png', mimeType: 'image/png', buffer: png })
  await expect(page.getByAltText('待识别鸟类预览')).toBeVisible()
  await page.getByRole('button', { name: '获取 AI 候选' }).click()
  await expect(page.getByRole('heading', { name: '请结合现场特征确认' })).toBeVisible()
  await expect(page.getByText('Top 3', { exact: true })).toBeVisible()
  await expect(page.getByLabel('综合分数 88%')).toBeVisible()
  await expect(page.getByText('模型 92%')).toBeVisible()
  await expect(page.getByText('环境 81%')).toBeVisible()
  expect(demo.isConfirmed()).toBe(false)

  await page.getByRole('button', { name: '确认候选并生成观察' }).click()
  await expect(page.getByText('记录成功')).toBeVisible()
  expect(demo.isConfirmed()).toBe(true)

  await page.goto('/observations')
  await expect(page.getByRole('heading', { name: '白鹭' })).toBeVisible()
  await expect(page.getByText('照片暂不可用')).toBeVisible()
  await page.getByRole('button', { name: '重新加载' }).click()
  const photo = page.getByRole('img', { name: '白鹭的观察照片' })
  await expect(photo).toHaveJSProperty('naturalWidth', 1)
  await expect(photo).toHaveAttribute('src', /^blob:/)
  const thumbnail = page.getByRole('button', { name: '放大白鹭的观察照片' })
  await thumbnail.click()
  const viewer = page.getByRole('dialog', { name: '白鹭' })
  await expect(viewer).toBeVisible()
  const fullPhoto = viewer.getByRole('img', { name: '白鹭的观察照片' })
  await expect(fullPhoto).toHaveJSProperty('naturalWidth', 1)
  await expect(fullPhoto).toHaveCSS('object-fit', 'contain')
  await page.keyboard.press('Escape')
  await expect(viewer).toBeHidden()
  await expect(thumbnail).toBeFocused()
  await page.getByRole('textbox', { name: '搜索观察' }).fill('没有匹配的地点')
  await page.getByRole('button', { name: '清除筛选' }).click()
  await expect(page.getByRole('heading', { name: '白鹭' })).toBeVisible()
  await page.goto('/dashboard')
  await expect(page.getByText('观察次数').locator('..').getByText('1', { exact: true })).toBeVisible()
})

test('all public pages fit the current viewport', async ({ page }) => {
  for (const path of ['/', '/identify', '/observations', '/dashboard', '/about']) {
    await page.goto(path)
    await expect(page.locator('main')).toBeVisible()
    const dimensions = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }))
    expect(dimensions.scrollWidth, `${path} has horizontal overflow`).toBeLessThanOrEqual(dimensions.clientWidth)
  }
})
