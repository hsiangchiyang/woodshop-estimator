import { expect, test, type Page } from '@playwright/test'
import { confirmHours } from './availability'

const decision = (page: Page) => page.getByRole('heading', { name: /^(Yes|No|Needs review)$/ })

async function approvedJob(page: Page) {
  await page.goto('/')
  await page.getByLabel('Delivery window').selectOption('4')
  await confirmHours(page)
  await page.getByLabel('Client offer').fill('19660')
  await page.getByLabel('Preview check outcomes').check()
  await page.getByLabel('Preview trade topics').check()
  await expect(decision(page)).toHaveText('Yes')
  await expect(page.getByTestId('preview')).toContainText('"marginMet": true')
}

async function suspended(page: Page) {
  await expect(decision(page)).toHaveCount(0)
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByRole('article')).toHaveCount(0)
  await expect(page.getByText(/Wood ready on day|Up to \d+ hr/)).toHaveCount(0)
  await expect(page.getByTestId('job-cost')).toHaveCount(0)
  await expect(page.getByTestId('suggested-quote')).toHaveCount(0)
  await expect(page.getByTestId('preview')).toBeEmpty()
  await expect(page.getByRole('button', { name: 'Suggest a trade' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Explain checks' })).toBeDisabled()
  await expect(page.getByTestId('topics')).toBeEmpty()
}

test('W9 replacing an approved offer in one paste suspends the decision and suppresses both previews', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await approvedJob(page)
  const offer = page.getByLabel('Client offer')
  await expect(page.getByTestId('topics')).toHaveText('["furniture"]')
  await page.evaluate(() => navigator.clipboard.writeText('15000.001'))
  await offer.press('ControlOrMeta+a')
  await offer.press('ControlOrMeta+v')
  await expect(offer).toHaveValue('15000.001')
  await expect(offer).toHaveAccessibleDescription(/whole number of cents/)
  await suspended(page)
  await offer.fill('15000')
  await expect(decision(page)).toHaveText('No')
  await expect(page.getByTestId('preview')).toContainText('"marginMet": false')
  await offer.fill('19660')
  await expect(decision(page)).toHaveText('Yes')
  await expect(page.getByTestId('preview')).toContainText('"marginMet": true')
  await expect(page.getByTestId('topics')).toHaveText('["furniture"]')
  await expect(page.getByRole('region', { name: 'Optional helper' })).toContainText('No actions taken')
})

test('W10 required fields and a cost overflow suspend an approved job until corrected', async ({ page }) => {
  await approvedJob(page)
  for (const [label, invalid] of [
    ['Import lead time', ''], ['Build and finish', ''], ['Walnut on hand', '24.0001'],
    ['Walnut needed', '-1'], ['Free bench hours in 3 weeks', ''], ['Free booth hours in 4 weeks', ''],
    ['Bench hours needed', '1e-999'], ['Booth hours needed', ''], ['Margin floor', '100'],
    ['Stock unit cost', '0.001'], ['Import unit price', '-1'], ['Labour rate', '90071992547409.92'],
    ['Other materials', ''],
  ]) {
    const field = page.getByLabel(label)
    const original = await field.inputValue()
    await field.fill(invalid)
    await expect(field).toHaveAttribute('aria-invalid', 'true')
    await suspended(page)
    await field.fill(original)
    await expect(decision(page)).toHaveText('Yes')
  }
  const labour = page.getByLabel('Labour rate')
  await labour.fill('90071992547409.91')
  await expect(page.getByRole('alert')).toContainText('outside the supported range')
  await suspended(page)
  await labour.fill('55')
  await expect(decision(page)).toHaveText('Yes')
  await page.getByLabel('Client offer').clear()
  await expect(page.getByTestId('suggested-quote')).toHaveText('$19,656')
  await expect(decision(page)).toHaveText('Yes')
})

test('keyboard edits distinguish an incomplete or malformed offer from a deliberate blank', async ({ page }) => {
  await approvedJob(page)
  const offer = page.getByLabel('Client offer')
  for (const input of ['-', '.', '19660.', '1e', '1e-', '1e999', '1.e5', '15,000', ' ']) {
    await offer.press('ControlOrMeta+a')
    await offer.pressSequentially(input)
    await expect(offer).toHaveValue(input)
    await expect(offer).toHaveAttribute('aria-invalid', 'true')
    await suspended(page)
  }
  await offer.press('ControlOrMeta+a')
  await offer.press('Backspace')
  await expect(page.getByTestId('suggested-quote')).toHaveText('$19,656')
  await offer.pressSequentially('0')
  await expect(decision(page)).toHaveText('No')
  await expect(page.getByTestId('suggested-quote')).toHaveCount(0)
})

test('both errors must clear and the decision uses edits made while suspended', async ({ page }) => {
  await approvedJob(page)
  const offer = page.getByLabel('Client offer')
  const booth = page.getByLabel('Usable booth hours')
  await booth.fill('45')
  await expect(booth).toBeFocused()
  await suspended(page)
  await offer.fill('1.001')
  await expect(booth).toHaveValue('45')
  await page.getByLabel('Other materials').fill('5000')
  await offer.fill('15000')
  await suspended(page)
  await booth.fill('44')
  await expect(decision(page)).toHaveText('No')
  await expect(page.getByTestId('job-cost')).toHaveText('$16,859.20')
  await expect(page.getByRole('article', { name: 'Price coverage' })).toContainText('$1,859.20 under cost')
  await expect(page.getByLabel('Bench before booth')).toHaveValue('')
  await booth.fill('-1')
  await page.getByLabel('Delivery window').selectOption('3')
  await expect(booth).toHaveValue('')
  await expect(decision(page)).toHaveText('No')
})

test('an edit with the same outcomes creates no helper activity', async ({ page }) => {
  await approvedJob(page)
  const before = await page.getByTestId('preview').innerText()
  await page.getByLabel('Client offer').fill('20000')
  await page.getByLabel('Preview trade topics').uncheck()
  expect(await page.getByTestId('preview').innerText()).toBe(before)
  await expect(page.getByTestId('topics')).toBeEmpty()
  await expect(page.getByRole('region', { name: 'Optional helper' })).toContainText('No actions taken')
})
