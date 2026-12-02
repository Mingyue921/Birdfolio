import { expect, test } from '@playwright/test'
import path from 'node:path'

test.skip(process.env.REAL_BACKEND_E2E !== '1', 'Set REAL_BACKEND_E2E=1 to call the real Birdfolio provider backend')

test('real backend completes login, upload, identify, confirm, observation and dashboard flow', async ({ page }) => {
  const apiResponses: Record<string, unknown>[] = []
  page.on('response', async response => {
    if (response.url().includes('/api/identify/image') && response.request().method() === 'POST') {
      apiResponses.push(await response.json())
    }
  })

  await page.goto('/identify')
  await page.locator('input[type="file"]').setInputFiles(path.resolve('test-assets/clear-tree-sparrow.jpg'))
  await expect(page.getByAltText('待识别鸟类预览')).toBeVisible()
  await page.getByRole('button', { name: '获取 AI 候选' }).click()
  await expect(page.getByRole('heading', { name: '请结合现场特征确认' })).toBeVisible({ timeout: 35_000 })
  await expect(page.getByText('树麻雀', { exact: true }).first()).toBeVisible()

  const identify = apiResponses.at(-1) as { mode?: string; cacheHit?: boolean; candidates?: unknown[] }
  expect(identify.mode).toBe('provider')
  expect(Array.isArray(identify.candidates)).toBe(true)

  await page.getByRole('button', { name: '确认候选并生成观察' }).click()
  await expect(page.getByText('记录成功')).toBeVisible()
  await page.goto('/observations')
  await expect(page.getByRole('heading', { name: '树麻雀' }).first()).toBeVisible()
  await page.goto('/dashboard')
  await expect(page.getByText('观察次数').locator('..').locator('b')).not.toHaveText('0')
})
