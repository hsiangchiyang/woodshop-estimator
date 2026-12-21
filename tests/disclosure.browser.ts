import { confirmHours } from './availability'
import { expect, test, type Page } from '@playwright/test'

const seededOutcomes = {
  benchKnown: true, benchFits: true,
  boothKnown: true, boothFits: false,
  timingKnown: true, timingFits: false,
  marginKnown: true, marginMet: false,
  fundingKnown: true, fundingCovered: true,
}

test('P1 enabling every preview exposes only trade topics and check outcomes', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Customer notes').fill('Contact: Jane M.J. Catering, $300 deposit')
  const helper = page.locator('.disclosure')
  for (const option of await helper.getByRole('checkbox').all()) await option.check()
  expect(await helper.locator('pre').allTextContents()).toEqual([
    '["furniture"]',
    JSON.stringify(seededOutcomes, null, 2),
  ])
})

test('P1 independent previews stay local and leave manual decisions intact offline', async ({ page, context, baseURL }) => {
  const requests: string[] = []
  const dialogs: string[] = []
  const errors: string[] = []
  await context.route('**/*', route => {
    return new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort()
  })
  page.on('request', request => requests.push(request.url()))
  page.on('pageerror', error => errors.push(error.message))
  page.on('dialog', async dialog => {
    dialogs.push(dialog.message())
    await dialog.dismiss()
  })

  await page.goto('/')
  const panel = page.getByRole('region', { name: 'Optional helper' })
  const trade = panel.getByLabel('Preview trade topics')
  const checks = panel.getByLabel('Preview check outcomes')
  const job = page.getByRole('region', { name: 'Job details' })
  const demo = panel.getByLabel('Demo request')
  const notes = job.getByLabel('Customer notes')
  const verdict = page.getByRole('region', { name: 'Job verdict' })
  const decisions = await verdict.innerText()
  const needs = () => job.locator('input, select').evaluateAll(fields =>
    fields.map(field => (field as HTMLInputElement).value))
  const original = await needs()

  async function previews(topics: string[], outcomes: Record<string, boolean> | null) {
    expect(await panel.locator('pre').allTextContents()).toEqual([
      topics.length ? JSON.stringify(topics) : '',
      outcomes ? JSON.stringify(outcomes, null, 2) : '',
    ])
    const suggest = panel.getByRole('button', { name: 'Suggest a trade' })
    await expect(suggest).toBeEnabled({ enabled: !!topics.length })
    await expect(panel.getByRole('button', { name: 'Explain checks' })).toBeEnabled({ enabled: !!outcomes })
    await expect(panel).toContainText('No actions taken. Nothing left this browser.')
    await expect(panel.locator('li, time')).toHaveCount(0)
    expect(dialogs).toEqual([])
  }

  await expect(panel.getByRole('checkbox')).toHaveCount(2)
  await expect(panel.getByRole('button')).toHaveCount(2)
  await expect(panel.getByRole('textbox')).toHaveCount(0)
  await expect(trade).not.toBeChecked()
  await expect(checks).not.toBeChecked()
  await previews([], null)
  expect(requests.every(url => new URL(url).origin === baseURL)).toBe(true)
  requests.length = 0
  await context.setOffline(true)

  await notes.fill('Sam Birch, walnut cabinet, $300 deposit, : short')
  await expect(demo).toHaveCount(0)
  await previews([], null)
  await trade.press('Space')
  await previews(['furniture'], null)
  await checks.check()
  await previews(['furniture'], seededOutcomes)
  await demo.selectOption({ label: 'Oak desk and boxed lunches' })
  await previews(['furniture', 'food'], seededOutcomes)
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  if (process.env.OWNER_SCREENSHOTS) {
    await panel.screenshot({ path: process.env.OWNER_SCREENSHOTS + '/disclosure-mobile.png' })
  }

  await demo.selectOption({ label: 'Buffet table' })
  await previews(['ambiguous'], seededOutcomes)
  await demo.selectOption({ label: 'Plumbing repair' })
  await previews([], seededOutcomes)
  await expect(panel).toContainText('Continue with the manual estimate')
  await demo.selectOption({ label: 'Boxed lunches for 24' })
  await trade.uncheck()
  await previews([], seededOutcomes)
  expect(await needs()).toEqual(original)
  expect(await verdict.innerText()).toBe(decisions)
  await checks.uncheck()
  await previews([], null)

  await job.getByLabel('Delivery window').selectOption('4')
  await confirmHours(page)
  await job.getByLabel('Client offer').fill('19660')
  await expect(verdict.getByRole('heading', { name: 'Yes', exact: true })).toBeVisible()
  await previews([], null)
  await trade.check()
  await checks.check()
  await previews(['food'], { ...seededOutcomes, boothFits: true, timingFits: true, marginMet: true })
  await expect(verdict.getByRole('heading', { name: 'Yes', exact: true })).toBeVisible()
  await demo.selectOption({ label: 'Buffet table' })
  await expect(verdict.getByRole('heading', { name: 'Yes', exact: true })).toBeVisible()
  await expect(page.getByLabel('Usable bench hours')).toHaveValue('120')
  await expect(page.getByLabel('Usable booth hours')).toHaveValue('44')
  await expect(job.getByLabel('Client offer')).toHaveValue('19660')
  await expect(notes).toHaveValue('Sam Birch, walnut cabinet, $300 deposit, : short')
  expect(requests).toEqual([])

  await context.setOffline(false)
  await page.reload()
  await expect(trade).not.toBeChecked()
  await expect(checks).not.toBeChecked()
  await previews([], null)
  await expect(notes).toHaveValue('')
  await trade.check()
  await expect(demo).toHaveValue('media-console')
  await previews(['furniture'], null)
  expect(requests.every(url => new URL(url).origin === baseURL)).toBe(true)
  expect(errors).toEqual([])
})

test('P1 the editable console opens directly without a classification step', async ({ page }) => {
  await page.goto('/')
  const job = page.getByRole('region', { name: 'Job details' })
  await expect(job.getByLabel('Work requested')).toHaveCount(0)
  await expect(job).toContainText('Walnut media console')
  await expect(job.locator('textarea')).toHaveCount(1)
  await expect(job.getByLabel('Customer notes')).toHaveValue('')
  for (const [label, value] of [
    ['Delivery window', '3'], ['Client offer', '15000'], ['Bench hours needed', '96'],
    ['Booth hours needed', '32'], ['Walnut needed', '80'], ['Other materials', '4848'],
    ['Build and finish', '10'],
  ]) await expect(job.getByLabel(label)).toHaveValue(value)
  await expect(page.getByTestId('job-cost')).toHaveText('$16,707.20')
  await expect(page.getByRole('heading', { name: 'No', exact: true })).toBeVisible()
  await job.getByLabel('Client offer').clear()
  await expect(page.getByTestId('suggested-quote')).toHaveText('$19,656')
  await job.getByLabel('Other materials').fill('4948')
  await expect(page.getByTestId('job-cost')).toHaveText('$16,807.20')
  await expect(page.locator('.disclosure input:checked')).toHaveCount(0)
})

test('P1 demo inputs and private notes are isolated under every preview setting', async ({ page }) => {
  await page.goto('/')
  const panel = page.getByRole('region', { name: 'Optional helper' })
  const notes = page.getByLabel('Customer notes')
  const trade = panel.getByLabel('Preview trade topics')
  const demo = panel.getByLabel('Demo request')
  const verdict = page.getByRole('region', { name: 'Job verdict' })
  const original = await verdict.innerText()
  const examples = [
    ['Walnut media console', '["furniture"]'],
    ['Boxed lunches for 24', '["food"]'],
    ['Buffet table', '["ambiguous"]'],
    ['Oak desk and boxed lunches', '["furniture","food"]'],
    ['Plumbing repair', ''],
    ['No example', ''],
  ]
  const privateNotes = [
    'Contact: Jane M.J.\nCatering, 555-0147', 'Catering? No thanks—build an oak desk',
    'Build an oak desk\nNo catering, walnut cabinet', 'Sam Birch, walnut cabinet, $300 deposit',
    'sam@catering.example', '123 Catering Hill Rd#2', 'PO # Catering', '20k, $45/bf, 15%',
    '300 linear feet', 'Sixty boxed lunch orders', '４５ guests', 'Catering: short notice', '',
  ]
  for (const [label, topics] of examples) {
    await trade.check()
    await expect(panel).toContainText(/simulat/i)
    await demo.selectOption({ label })
    for (const showTrade of [false, true]) {
      await trade.setChecked(showTrade)
      for (const checks of [false, true]) {
        await panel.getByLabel('Preview check outcomes').setChecked(checks)
        for (const note of privateNotes) {
          await notes.fill(note)
          expect(await panel.locator('pre').allTextContents()).toEqual([
            showTrade ? topics : '',
            checks ? JSON.stringify(seededOutcomes, null, 2) : '',
          ])
        }
        expect(await verdict.innerText()).toEqual(original)
        await expect(panel).toContainText('No actions taken')
      }
    }
  }
})

// Observe the local call at the module boundary without adding hooks to the app.
async function observeExplanations(page: Page, unavailable = false) {
  const inputs: string[][] = []
  await page.exposeFunction('recordInput', (values: string[]) => inputs.push(values))
  await page.route('**/src/explain.ts', route => route.fulfill({
    contentType: 'text/javascript',
    body: `import { explainChecks as explain } from '/src/explain.ts?original'
      export function explainChecks(...args) {
        window.recordInput(args.map(input => JSON.stringify(input, null, 2)))
        if (${unavailable}) throw new Error("private diagnostic")
        return explain(...args)
      }`,
  }))
  return inputs
}

test('P2 explains failed margin and funding separately from unconfirmed hours', async ({ page, context }) => {
  const inputs = await observeExplanations(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await context.setOffline(true)
  const requests: string[] = []
  page.on('request', request => requests.push(request.url()))
  await page.getByLabel('Delivery window').selectOption('4')
  await page.getByLabel('Available funds').fill('0')
  await page.getByLabel('Customer notes').fill('Timing: short notice for catering.')
  await page.getByLabel('Preview trade topics').check()
  await page.getByLabel('Demo request').selectOption({ label: 'Boxed lunches for 24' })
  await page.getByLabel('Preview check outcomes').check()

  const expected = JSON.stringify({
    benchKnown: false, boothKnown: false, timingKnown: true, timingFits: true,
    marginKnown: true, marginMet: false, fundingKnown: true, fundingCovered: false,
  }, null, 2)
  const panel = page.getByRole('region', { name: 'Optional helper' })
  const explain = panel.getByRole('button', { name: 'Explain checks' })
  expect(await panel.getByTestId('preview').textContent()).toBe(expected)
  await expect(panel.getByRole('button', { name: 'Suggest a trade' })).toBeEnabled()
  await expect(panel).toContainText('No actions taken')
  await expect(explain).toBeEnabled()
  await explain.press('Enter')
  const confirmation = panel.getByRole('group', { name: 'Confirm explanation' })
  expect(await confirmation.locator('pre').textContent()).toBe(expected)
  await expect(panel).toContainText('No actions taken')
  expect(inputs).toEqual([])
  await confirmation.getByRole('button', { name: 'Approve once' }).click()
  expect(inputs).toEqual([[expected]])
  const draft = panel.getByRole('status')
  await expect(draft).toHaveText('The price misses the required margin. Available funds fall short. Confirm usable bench hours. Check booth availability and, if needed, the order of work.')
  const entry = panel.getByRole('listitem')
  await expect(entry).toContainText('Explain checks · Completed')
  await expect(entry.locator('time')).toBeVisible()
  await entry.locator('summary').click()
  await expect(entry.locator('pre')).toBeVisible()
  expect(await entry.locator('pre').textContent()).toBe(expected)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await expect(page.getByRole('heading', { name: 'No', exact: true })).toBeVisible()
  expect(requests).toEqual([])
})

test('P2 a booth-only job can pass without confirming the order of work', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Delivery window').selectOption('4')
  await page.getByLabel('Bench hours needed').fill('0')
  await expect(page.getByLabel('Bench before booth')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Needs review', exact: true })).toBeVisible()

  const panel = page.getByRole('region', { name: 'Optional helper' })
  await panel.getByLabel('Preview check outcomes').check()
  await panel.getByRole('button', { name: 'Explain checks' }).click()
  await panel.getByRole('button', { name: 'Approve once' }).click()
  await expect(panel.getByRole('status')).toHaveText('Check booth availability and, if needed, the order of work.')

  await page.getByLabel('Usable booth hours').fill('32')
  await expect(page.getByRole('heading', { name: 'Yes', exact: true })).toBeVisible()
})

test('P2 each attempt needs fresh approval for the current estimate, even with identical flags', async ({ page }) => {
  const inputs = await observeExplanations(page)
  await page.goto('/')
  const panel = page.getByRole('region', { name: 'Optional helper' })
  const checks = panel.getByLabel('Preview check outcomes')
  const explain = panel.getByRole('button', { name: 'Explain checks' })
  const approve = panel.getByRole('button', { name: 'Approve once' })
  const offer = page.getByLabel('Client offer')
  const log = panel.getByRole('listitem')
  const expected = JSON.stringify(seededOutcomes, null, 2)
  await checks.check()
  await explain.click()
  await panel.getByRole('button', { name: 'Cancel' }).click()
  await expect(approve).toHaveCount(0)
  await explain.click()
  await checks.uncheck()
  await expect(explain).toBeDisabled()
  await checks.check()
  await expect(approve).toHaveCount(0)
  await explain.click()
  await offer.fill('15001')
  await offer.fill('15000')
  expect(await panel.getByTestId('preview').textContent()).toBe(expected)
  await expect(approve).toHaveCount(0)
  await explain.click()
  await offer.fill('15000.001')
  await expect(approve).toHaveCount(0)
  await expect(explain).toBeDisabled()
  await offer.fill('15000')
  await expect(log).toHaveCount(0)
  expect(inputs).toEqual([])

  for (let i = 0; i < 2; i++) {
    await explain.click()
    await expect(log).toHaveCount(i)
    await approve.click()
    await expect(approve).toHaveCount(0)
    await expect(log).toHaveCount(i + 1)
    await expect(panel.getByRole('status')).toContainText('margin')
  }
  await page.getByLabel('Available funds').clear()
  await expect(panel.getByRole('status')).toBeEmpty()
  expect(inputs).toEqual([[expected], [expected]])
  await checks.uncheck()
  expect(await log.locator('pre').allTextContents()).toEqual([expected, expected])
  await page.reload()
  await expect(checks).not.toBeChecked()
  await expect(log).toHaveCount(0)
  await expect(explain).toBeDisabled()
})

test('P2 an unavailable helper receives only approved outcomes and leaves the decision usable', async ({ page }) => {
  const inputs = await observeExplanations(page, true)
  await page.goto('/')
  const panel = page.getByRole('region', { name: 'Optional helper' })
  await panel.getByLabel('Preview trade topics').check()
  await page.getByLabel('Customer notes').fill('Private enquiry: short notice')
  await panel.getByLabel('Preview check outcomes').check()
  const bytes = JSON.stringify(seededOutcomes, null, 2)
  expect(await panel.getByTestId('preview').textContent()).toBe(bytes)
  await panel.getByRole('button', { name: 'Explain checks' }).click()
  const confirm = panel.getByRole('group', { name: 'Confirm explanation' })
  expect(await confirm.locator('pre').textContent()).toBe(bytes)
  expect(inputs).toEqual([])
  await confirm.getByRole('button', { name: 'Approve once' }).click()
  await expect(panel.getByRole('status')).toContainText('unavailable')
  expect(inputs).toEqual([[bytes]])
  const attempt = panel.getByRole('listitem')
  await expect(attempt).toContainText('Explain checks · Failed')
  expect(await attempt.locator('pre').textContent()).toBe(bytes)
  await expect(panel).not.toContainText('private diagnostic')
  await page.getByLabel('Delivery window').selectOption('4')
  await confirmHours(page)
  await page.getByLabel('Client offer').fill('19660')
  await expect(page.getByRole('heading', { name: 'Yes', exact: true })).toBeVisible()
  await expect(attempt).toHaveCount(1)
  await expect(panel.getByRole('status')).toBeEmpty()
  expect(inputs).toHaveLength(1)
})

test('P2 an empty check preview cannot open a confirmation', async ({ page }) => {
  await page.route('**/src/disclosure.ts*', route => route.fulfill({
    contentType: 'text/javascript',
    body: `export const demoRequests = [{ id: '' }]
      export const tradeTopics = () => []
      export const checkOutcomes = () => ({})`,
  }))
  await page.goto('/')
  await page.getByLabel('Preview check outcomes').check()
  await expect(page.getByTestId('preview')).toBeEmpty()
  await expect(page.getByRole('button', { name: 'Explain checks' })).toBeDisabled()
  await expect(page.getByRole('region', { name: 'Optional helper' })).toContainText('No actions taken')
})

test('F3 keeps every check, cost, advance and counteroffer across demo and permission changes', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Delivery window').selectOption('4')
  await confirmHours(page)
  await page.getByLabel('Client offer').fill('19660')
  await page.getByLabel('Deposit percentage').fill('30')
  await page.getByLabel('Available funds').fill('8000')
  const decision = page.getByRole('region', { name: 'Job verdict' })
  await expect(decision.getByRole('heading', { name: 'No', exact: true })).toBeVisible()
  await expect(decision).toContainText('$8,678.00 on day 21')
  await expect(decision).toContainText('$6,576.00 total')
  const estimate = () => page.locator('#decision, .cash').allInnerTexts()
  const before = await estimate()
  for (const checks of [false, true]) {
    await page.getByLabel('Preview check outcomes').setChecked(checks)
    await page.getByLabel('Preview trade topics').check()
    for (const id of ['boxed-lunches', 'buffet-table', 'mixed-request', 'plumbing', '', 'media-console']) {
      await page.getByLabel('Demo request').selectOption({ value: id })
      expect(await estimate()).toEqual(before)
    }
    await page.getByLabel('Preview trade topics').uncheck()
    expect(await estimate()).toEqual(before)
  }
})
