import { expect, test, type Page } from '@playwright/test'
import { confirmHours } from './availability'
import { casesV1, jobs, requests } from './decisionCases'
import { observeSuggestions } from './observeSuggestions'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function replace(page: Page, action: string, trade: string, confirm: boolean) {
  let warning = ''
  page.once('dialog', dialog => {
    warning = dialog.message()
    return confirm ? dialog.accept() : dialog.dismiss()
  })
  await button(page, action + trade).click()
  expect(warning).toContain('replace')
  expect(warning).toContain(trade)
}

async function enterJob(page: Page, key: keyof typeof jobs) {
  const job = jobs[key]
  if (job.trade === 'woodworking') {
    if (job.weeks === 4) {
      await page.getByLabel('Delivery window').selectOption('4')
      await confirmHours(page)
    }
    await page.getByLabel('Deposit percentage').fill(String(job.deposit))
  } else {
    await page.getByRole('textbox', { name: 'Service capacity' }).fill(String(job.capacity))
    await page.getByLabel('Usable kitchen hours').fill(String(job.hours))
  }
  await page.getByLabel('Client offer').fill(String(job.offer))
  await page.getByLabel('Available funds').fill(String(job.funds ?? ''))
}

async function estimate(page: Page) {
  return {
    fields: await page.locator('main :is(input, select, textarea):not(.disclosure *)')
      .evaluateAll(fields => fields.map(field => {
        const input = field as HTMLInputElement
        return [input.value, input.checked]
      })),
    verdict: await page.locator('.verdict-panel').innerText(),
  }
}

for (const row of casesV1) {
  test(`v1 ${row.group} ${row.id} ${row.demo || 'empty'} ${row.action} → ${row.job}`, async ({ page }) => {
    const { action, template } = row
    const request = requests[row.demo]
    const payload = request.topics.length ? JSON.stringify(request.topics) : ''
    const attempted = row.group !== 'fallback' || action === 'unavailable'
    const inputs = await observeSuggestions(page, action === 'unavailable')
    await page.goto('/')
    if (row.start === 'C9') await replace(page, 'Switch to ', 'catering', true)
    await enterJob(page, row.start)
    await page.getByLabel('Customer notes').fill('Private revision for 24')
    const original = await estimate(page)
    const permission = page.getByLabel('Preview trade topics')
    const suggest = button(page, 'Suggest a trade')
    const result = page.locator('.trade-result')
    const choice = page.getByLabel('Template to apply')
    const question = page.getByText('Is this furniture or food service?', { exact: true })
    const log = page.locator('.activity li')

    async function checkAttempts() {
      expect(inputs, 'actual helper arguments').toEqual(attempted ? [[payload]] : [])
      expect(await log.locator('pre').allTextContents()).toEqual(attempted ? [payload] : [])
      if (attempted) await expect(log).toContainText('Suggest a trade · ' + (action === 'unavailable' ? 'Failed' : 'Completed'))
    }

    await test.step('Payload', async () => {
      await expect(permission).not.toBeChecked()
      await expect(suggest).toBeDisabled()
      await expect(page.getByTestId('topics')).toBeEmpty()
      await permission.check()
      const menu = page.getByLabel('Demo request')
      // Exercise an unrecognized value through the real selector's change handler.
      if (action === 'unknown') await menu.evaluate(el => el.append(new Option('Unknown', 'unknown')))
      await menu.selectOption({ value: row.demo })
      await expect(menu).toHaveValue(row.demo)
      expect(await page.getByTestId('topics').textContent()).toBe(payload)
      if (action === 'empty' || action === 'unsupported' || action === 'unknown') {
        await expect(suggest).toBeDisabled()
      } else {
        expect(payload, 'A pending approval requires at least one topic').not.toBe('')
        await suggest.click()
        const confirmation = page.getByRole('group', { name: 'Confirm trade suggestion' })
        expect(await confirmation.locator('pre').textContent()).toBe(payload)
        await expect(confirmation.getByRole('button', { name: 'Approve once' })).toBeEnabled()
        expect(inputs).toEqual([])
        await expect(log).toHaveCount(0)
        if (action === 'cancelled') await button(page, 'Cancel').click()
        else if (action === 'stale') {
          await permission.uncheck()
          await permission.check()
        } else await button(page, 'Approve once').click()
        await expect(button(page, 'Approve once')).toHaveCount(0)
      }
      await checkAttempts()
    })

    await test.step('Owner choice', async () => {
      expect(await estimate(page), 'simulation must preserve the open job').toEqual(original)
      if (row.group === 'clear') {
        await expect(result).toContainText('Simulated suggestion · ' + request.response)
        await expect(choice).toHaveValue(String(request.response))
        if (action === 'correct') await choice.selectOption(template)
        if (action === 'refuse') await button(page, 'Keep current estimate').click()
      } else if (row.group === 'unclear') {
        await expect(question).toHaveCount(1)
        await expect(choice).toHaveCount(0)
        await button(page, action).click()
      } else if (action === 'unsupported') {
        await expect(result).toContainText('Unsupported trade. No estimate was created')
      } else if (action === 'unavailable') {
        await expect(result).toContainText('Simulation unavailable')
      } else if (payload) await expect(result).toBeEmpty()
      else await expect(result).toContainText('No trade topics')

      await expect(question).toHaveCount(0)
      const manual = row.group === 'fallback' || action === 'Skip'
      if (manual || template === 'keep') {
        await expect(choice).toHaveCount(0)
        await expect(result.getByRole('button')).toHaveCount(0)
      } else await expect(choice).toHaveValue(template)
      if (manual && action !== 'cancelled' && action !== 'stale') {
        await expect(result.getByRole('link', { name: 'switch trades at the top' })).toBeVisible()
      }
      expect(await estimate(page), 'no replacement before confirmation').toEqual(original)
      if (template !== 'keep') {
        const control = manual ? 'Switch to ' : 'Apply '
        await replace(page, control, template, false)
        expect(await estimate(page), 'declined replacement').toEqual(original)
        await replace(page, control, template, true)
        await expect(page.getByLabel('Customer notes')).toHaveValue('')
        await expect(permission).not.toBeChecked()
        await expect(choice).toHaveCount(0)
        const catering = template === 'catering'
        await expect(page.getByLabel('Client offer')).toHaveValue(catering ? '1000' : '15000')
        if (catering) await expect(page.getByLabel('Usable kitchen hours')).toHaveValue('10')
        else await expect(page.getByLabel('Delivery window')).toHaveValue('3')
        await expect(page.getByLabel(catering ? 'Portions' : 'Bench hours needed', { exact: true }))
          .toHaveValue(catering ? '60' : '96')
      }
      await checkAttempts()
    })

    await test.step('Business decision', async () => {
      // Never recreate a refused or unsupported job. Assess the untouched original.
      if (template !== 'keep') await enterJob(page, row.job)
      const { trade, checks, fits } = jobs[row.job]
      const capacities = trade === 'woodworking'
        ? ['Bench hours', 'Booth hours', 'Walnut timing']
        : ['Service capacity', 'Kitchen hours', 'Ingredients and prep']
      await expect(page.locator('.checks h3')).toHaveText([...capacities, 'Price coverage'])
      await expect(page.locator('.checks .status')).toHaveText(checks.slice(0, 4).map(pass => pass ? 'Pass' : 'Short'))
      await expect(page.locator('.funding .status')).toHaveText(checks[4] === null ? 'Unknown' : checks[4] ? 'Covered' : 'Short')
      await expect(page.locator('.decision h2')).toHaveText(fits === null ? 'Needs review' : fits ? 'Yes' : 'No')
      await checkAttempts()
    })
  })
}
