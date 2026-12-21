import type { Page } from '@playwright/test'

export async function confirmHours(page: Page, booth = '44', bench = '120') {
  await page.getByLabel('Usable bench hours').fill(bench)
  await page.getByLabel('Usable booth hours').fill(booth)
  await page.getByLabel('Bench before booth').selectOption('yes')
}
