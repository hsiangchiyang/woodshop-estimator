import { expect, test, type Page } from '@playwright/test'
import metadata from '../package.json' with { type: 'json' }
import { buffet, decideCatering } from '../src/catering'
import { kitchenSettings, kitchenSnapshot } from '../src/snapshots'
import { confirmHours } from './availability'

function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true })
}

async function confirmAction(page: Page, name: string) {
  page.once('dialog', dialog => dialog.accept())
  await button(page, name).click()
}

test('L1 · W4 needs current stock, usable hours and funds even after deleting its settings', async ({ page }) => {
  await page.goto('/')
  const decision = page.locator('.decision h2')
  const offer = page.getByLabel('Client offer')
  const stock = page.getByLabel('Walnut on hand')
  const funds = page.getByLabel('Available funds')
  const floor = page.getByLabel('Margin floor')
  await page.getByLabel('Delivery window').selectOption('4')
  await offer.fill('19660')
  await confirmHours(page)
  await expect(decision).toHaveText('Yes')
  await expect(button(page, 'Save shop settings')).toBeVisible()
  await button(page, 'Save shop settings').click()
  await expect(button(page, 'Reopen settings')).toBeVisible()
  await expect(button(page, 'Reopen estimate')).toHaveCount(0)
  await button(page, 'Save estimate').click()
  await expect(button(page, 'Reopen estimate')).toBeVisible()
  await page.reload()
  await expect(offer).toHaveValue('15000')
  await expect(decision).toHaveText('No')
  await confirmAction(page, 'Reopen settings')
  await expect(offer).toHaveValue('15000')
  await expect(stock).toHaveValue('')
  await expect(funds).toHaveValue('')
  await floor.fill('25')
  await confirmAction(page, 'Delete settings')
  await expect(button(page, 'Reopen settings')).toHaveCount(0)
  await confirmAction(page, 'Reopen estimate')
  const history = page.getByRole('region', { name: 'Historical estimate' })
  await expect(history).toContainText('Yes')
  await expect(history).toContainText('$16,707.20')
  await expect(offer).toHaveValue('19660')
  await expect(floor).toHaveValue('15')
  await expect(stock).toHaveValue('')
  await expect(funds).toHaveValue('')
  await expect(decision).toHaveCount(0)
  await stock.fill('24')
  await expect(page.getByLabel('Usable bench hours')).toHaveValue('')
  await expect(page.getByLabel('Usable booth hours')).toHaveValue('')
  await expect(page.getByLabel('Bench before booth')).toHaveValue('')
  await expect(decision).toHaveText('Needs review')
  await confirmHours(page)
  await expect(decision).toHaveText('Needs review')
  await funds.fill('0')
  await expect(decision).toHaveText('No')
  await expect(page.getByLabel('Job funding')).toContainText('$6,712.00 short')
  await funds.fill('6712')
  await expect(decision).toHaveText('Yes')
  await confirmAction(page, 'Delete estimate')
  await expect(button(page, 'Delete estimate')).toHaveCount(0)
  await page.reload()
  await expect(button(page, 'Save estimate')).toBeEnabled()
  await expect(button(page, 'Reopen estimate')).toHaveCount(0)
  await expect(button(page, 'Reopen settings')).toHaveCount(0)
})

test('L1 · existing records survive an upgrade and an interrupted deletion warns once without replay', async ({ page }) => {
  // Seed the existing v1 store and tab flag before any application code runs.
  const name = metadata.storageId
  expect(name).toBeTruthy()
  const settings = kitchenSettings(buffet)
  const estimate = kitchenSnapshot(buffet, decideCatering(buffet))
  const actual = { version: 1, completionDate: '2024-02-29', scopeChanged: false, costs: estimate.costs }
  const original = [{ ...settings, estimate: null, id: 7 }, { ...settings, estimate, id: 12, actual }]
  await page.route('/existing', route => route.fulfill({ contentType: 'text/html', body: '<main></main>' }))
  await page.goto('/existing')
  await page.evaluate(({ name, original }) => new Promise<void>((resolve, reject) => {
    sessionStorage.setItem(name + ':deletion-interrupted', '1')
    sessionStorage.setItem(name + '-other:deletion-interrupted', '1')
    const open = indexedDB.open(name, 1)
    open.onupgradeneeded = () => {
      const store = open.result.createObjectStore('records', { keyPath: 'id', autoIncrement: true })
      for (const row of original) store.add(row)
    }
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      open.result.close()
      resolve()
    }
  }), { name, original })

  await page.goto('/')
  const status = page.locator('#saved [aria-live]')
  await expect(status).toContainText('Deletion could not be confirmed')
  await expect(button(page, 'Reopen settings')).toBeEnabled()
  await expect(button(page, 'Reopen estimate')).toBeEnabled()
  await expect(button(page, 'Edit actual costs')).toBeEnabled()
  expect(await records(page)).toEqual(original)
  expect(await page.evaluate(() => Object.entries(sessionStorage))).toEqual([[name + '-other:deletion-interrupted', '1']])
  expect(await page.evaluate(() => indexedDB.databases())).toEqual([{ name, version: 1 }])
  await page.reload()
  await expect(button(page, 'Edit actual costs')).toBeEnabled()
  await expect(status).toBeEmpty()
  expect(await records(page)).toEqual(original)
  await confirmAction(page, 'Delete estimate')
  await expect(button(page, 'Reopen estimate')).toHaveCount(0)
  expect(await records(page)).toEqual([original[0]])
  await confirmAction(page, 'Clear all saved data')
  await expect(status).toHaveText('Saved data cleared.')
  expect(await records(page)).toEqual([])
})

async function records(page: Page) {
  return page.evaluate(name => new Promise<any[]>((resolve, reject) => {
    const open = indexedDB.open(name)
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const request = db.transaction('records').objectStore('records').getAll()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
      db.close()
    }
  }), metadata.storageId)
}

// Hold a read transaction open so that a confirmed deletion cannot finish
// until the test releases it. No dependency on the speed of the device.
async function holdRead(page: Page) {
  return page.evaluateHandle(name => new Promise<() => void>((resolve, reject) => {
    const open = indexedDB.open(name)
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const store = db.transaction('records').objectStore('records')
      let pending = true
      function read() {
        store.count().onsuccess = () => { if (pending) read() }
      }
      read()
      db.close()
      resolve(() => { pending = false })
    }
  }), metadata.storageId)
}

async function guardsNavigation(page: Page) {
  return page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
}

async function abortWrites(page: Page) {
  await page.evaluate(() => {
    const transaction = IDBDatabase.prototype.transaction
    IDBDatabase.prototype.transaction = function (...args) {
      const tx = transaction.apply(this, args)
      // A duplicate key aborts the whole write, even after deletion was queued.
      if (tx.mode === 'readwrite') {
        const store = tx.objectStore('records')
        store.add({ id: 1 })
      }
      return tx
    }
  })
}

for (const [action, rollback, trade] of [
  ['Delete estimate', false, 'woodworking'],
  ['Delete estimate', true, 'catering'],
  ['Delete settings', true, 'woodworking'],
  ['Clear all saved data', true, 'woodworking'],
] as const) {
  test(`L1 · ${action} keeps its ${rollback ? 'failure' : 'confirmation'} through attempted template changes`, async ({ page }) => {
    await page.goto('/')
    if (trade === 'catering') await confirmAction(page, 'Switch to catering')
    const next = trade === 'catering' ? 'woodworking' : 'catering'
    await button(page, 'Save estimate').click()
    await button(page, 'Save shop settings').click()
    await expect(button(page, 'Reopen settings')).toBeEnabled()
    const original = await records(page)
    await page.getByLabel('Client offer').fill('16000')
    await page.getByLabel('Preview trade topics').check()
    await button(page, 'Suggest a trade').click()
    await button(page, 'Approve once').click()
    await expect(button(page, 'Apply woodworking')).toBeVisible()

    const release = await holdRead(page)
    if (rollback) await abortWrites(page)
    await confirmAction(page, action)
    const status = page.locator('#saved [aria-live]')
    await expect(status).toContainText('Deleting')
    const dialogs: string[] = []
    page.on('dialog', dialog => {
      dialogs.push(dialog.message())
      return dialog.accept()
    })
    // Applying even the current trade replaces the form and its saved list.
    for (const choice of [`Switch to ${next}`, 'Apply woodworking']) {
      await button(page, choice).click()
      expect(dialogs).toEqual([])
      await expect(status).toBeFocused()
      await expect(status).toBeInViewport()
      await expect(page.getByLabel('Client offer')).toHaveValue('16000')
    }
    await release.evaluate(finish => finish())
    await expect(status).toContainText(rollback ? 'Deletion could not be confirmed' : 'Deleted on this device.')
    await expect(page.locator('.saved-row')).toHaveCount(rollback ? 2 : 1)
    expect(await records(page)).toEqual(rollback ? original : [original[1]])
    await button(page, trade === 'catering' ? 'Apply woodworking' : 'Switch to catering').click()
    await expect(button(page, `Switch to ${trade}`)).toBeVisible()
    expect(dialogs).toHaveLength(1)
  })
}

test('L1 · clearing a long list brings the pending message into view on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 710 })
  await page.goto('/')
  for (let i = 0; i < 6; i++) await button(page, 'Save estimate').click()
  await button(page, 'Save shop settings').click()
  await expect(page.locator('.saved-row')).toHaveCount(7)
  const release = await holdRead(page)
  await confirmAction(page, 'Clear all saved data')
  const status = page.locator('#saved [aria-live]')
  await expect(status).toContainText('Deleting')
  await expect(status).toBeInViewport({ ratio: 1 })
  await release.evaluate(finish => finish())
  await expect(status).toHaveText('Saved data cleared.')
  await expect(page.locator('.saved-row')).toHaveCount(0)
})

for (const action of ['Delete estimate', 'Delete settings', 'Clear all saved data']) {
  test(`L1 · ${action} protects pending removal and survives reload after completion`, async ({ page }) => {
    await page.goto('/')
    await button(page, 'Save estimate').click()
    await button(page, 'Save shop settings').click()
    await expect(button(page, 'Reopen settings')).toBeEnabled()
    const original = await records(page)
    const [estimate, settings] = original
    const remaining = action === 'Clear all saved data' ? [] : [action === 'Delete settings' ? estimate : settings]

    // A previous success must not stand in for this deletion.
    await button(page, 'Save shop settings').click()
    await expect(button(page, 'Delete settings')).toHaveCount(2)
    page.once('dialog', dialog => dialog.accept())
    await button(page, 'Delete settings').last().click()
    const status = page.locator('#saved [aria-live]')
    await expect(status).toHaveText('Deleted on this device.')
    expect(await records(page)).toEqual(original)

    const release = await holdRead(page)
    await confirmAction(page, action)
    await expect(status).toContainText('Deleting')
    await expect(page.locator('.saved-row')).toHaveCount(2)
    await expect(button(page, 'Save estimate')).toBeDisabled()
    expect(await guardsNavigation(page)).toBe(true)
    const warning = page.waitForEvent('dialog')
    await page.evaluate(() => { setTimeout(() => location.reload(), 0) })
    const dialog = await warning
    expect(dialog.type()).toBe('beforeunload')
    await dialog.dismiss()
    await release.evaluate(finish => finish())
    await expect(status).toHaveText(action === 'Clear all saved data' ? 'Saved data cleared.' : 'Deleted on this device.')
    expect(await guardsNavigation(page)).toBe(false)
    await page.reload()
    await expect(button(page, 'Save estimate')).toBeEnabled()
    await expect(status).toBeEmpty()
    await expect(page.locator('.saved-row')).toHaveCount(remaining.length)
    expect(await records(page)).toEqual(remaining)
  })
}

for (const action of ['Delete estimate', 'Clear all saved data']) {
  test(`L1 · ${action} warns after a forced interruption without replaying the deletion`, async ({ page }) => {
    await page.goto('/')
    await button(page, 'Save estimate').click()
    await button(page, 'Save shop settings').click()
    await expect(button(page, 'Reopen settings')).toBeEnabled()
    const original = await records(page)
    await holdRead(page)
    page.on('dialog', dialog => dialog.accept())
    await button(page, action).click()
    await expect(page.locator('#saved [aria-live]')).toContainText('Deleting')
    await page.reload()
    await expect(button(page, 'Save estimate')).toBeEnabled()
    await expect(page.locator('#saved [aria-live]')).toContainText('Deletion could not be confirmed')
    await expect(page.locator('#saved [aria-live]')).toBeFocused()
    expect(await page.evaluate(() => sessionStorage.length)).toBe(0)
    await expect(page.locator('.saved-row')).toHaveCount(2)
    expect(await records(page)).toEqual(original)
    await button(page, action).click()
    await expect(button(page, 'Save estimate')).toBeEnabled()
    await page.reload()
    await expect(button(page, 'Save estimate')).toBeEnabled()
    await expect(page.locator('#saved [aria-live]')).toBeEmpty()
    expect(await records(page)).toEqual(action === 'Clear all saved data' ? [] : [original[1]])
  })

  test(`L1 · ${action} survives an immediate reload with an available database`, async ({ page }) => {
    await page.goto('/')
    await button(page, 'Save estimate').click()
    await button(page, 'Save shop settings').click()
    await expect(button(page, 'Reopen settings')).toBeEnabled()
    const [, settings] = await records(page)
    page.on('dialog', dialog => dialog.accept())
    await button(page, action).click()
    await page.reload()
    await expect(button(page, 'Save estimate')).toBeEnabled()
    expect(await records(page)).toEqual(action === 'Clear all saved data' ? [] : [settings])
  })

  test(`L1 · ${action} handles cancellation and an aborted transaction without claiming success`, async ({ page }) => {
    await page.goto('/')
    await button(page, 'Save estimate').click()
    await expect(button(page, 'Reopen estimate')).toBeEnabled()
    const original = await records(page)
    page.once('dialog', dialog => dialog.dismiss())
    await button(page, action).click()
    expect(await guardsNavigation(page)).toBe(false)
    expect(await records(page)).toEqual(original)

    await abortWrites(page)
    await confirmAction(page, action)
    await expect(page.locator('#saved [aria-live]')).toContainText('Deletion could not be confirmed')
    await expect(button(page, 'Reopen estimate')).toBeEnabled()
    expect(await guardsNavigation(page)).toBe(false)
    await page.reload()
    await expect(button(page, 'Reopen estimate')).toBeEnabled()
    expect(await records(page)).toEqual(original)
  })
}

test('L1 · only structured console inputs survive a lunch suggestion and two separate saves', async ({ page }) => {
  await page.goto('/')
  const trade = page.getByLabel('Preview trade topics')
  const checks = page.getByLabel('Preview check outcomes')
  const notes = page.getByLabel('Customer notes')
  const demo = page.getByLabel('Demo request')
  await notes.fill('Private guest list ８７')
  await page.getByLabel('Margin floor').fill('015.000')
  await page.getByLabel('Deposit percentage').fill('4e1')
  await page.getByLabel('Client offer').fill('18900.01')
  await trade.check()
  await checks.check()
  await demo.selectOption({ label: 'Boxed lunches for 24' })
  await button(page, 'Suggest a trade').click()
  await button(page, 'Approve once').click()
  await expect(page.locator('.activity li')).toHaveCount(1)
  expect(await records(page)).toEqual([])
  await button(page, 'Save shop settings').click()
  await expect(button(page, 'Reopen settings')).toBeEnabled()
  const settings = {
    id: 1, trade: 'woodworking', templateId: 'media-console', templateVersion: 1, formulaVersion: 1, shopVersion: 1,
    shop: {
      benchHoursFree3Weeks: 120, boothHoursFree3Weeks: 27, boothHoursFree4Weeks: 44, walnutOnHandBf: 24,
      stockUnitCents: 3600, importUnitCents: 4800, importLeadDays: 12, labourRateCents: 5500,
      overheadPercent: 18, marginFloorPercent: '15',
    }, estimate: null,
  }
  expect(await records(page)).toEqual([settings])
  await button(page, 'Save estimate').click()
  await expect(button(page, 'Reopen estimate')).toBeEnabled()
  expect(await records(page)).toEqual([settings, {
    ...settings, id: 2, estimate: {
      jobVersion: 1,
      job: { deliveryWeeks: 3, offerCents: 1890001, benchHours: 96, boothHours: 32,
        walnutBf: 80, otherMaterialsCents: 484800, buildFinishDays: 10 },
      hours: { bench: 120, booth: 27, inOrder: true },
      terms: {
        deposit: { percent: '40' }, depositDay: 0, balanceDelay: 7, payrollDay: 21,
        otherMaterialsDay: 1, otherMaterialsInvoiceDay: 1,
        walnut: { mode: 'credit', details: { paymentDay: 1, invoiceDay: 1 } },
      },
      funds: 900000, fits: false, costCents: 1670720, priceCents: 1890001, provisional: false,
      costs: [
        { id: 'stock', cents: 86400 }, { id: 'walnut', cents: 268800 }, { id: 'otherMaterials', cents: 484800 },
        { id: 'labour', cents: 704000 }, { id: 'overhead', cents: 126720 },
      ],
    },
  }])
  await page.reload()
  await expect(trade).not.toBeChecked()
  await expect(checks).not.toBeChecked()
  await expect(notes).toHaveValue('')
  await expect(page.locator('.activity li')).toHaveCount(0)
  await trade.check()
  await checks.check()
  await button(page, 'Explain checks').click()
  await notes.fill('Unsaved change')
  page.once('dialog', dialog => dialog.dismiss())
  await button(page, 'Reopen estimate').click()
  await expect(notes).toHaveValue('Unsaved change')
  await expect(button(page, 'Approve once')).toBeVisible()
  await confirmAction(page, 'Reopen estimate')
  await expect(page.locator('.job-template')).toContainText('Walnut media console')
  await expect(page.getByLabel('Client offer')).toHaveValue('18900.01')
  await expect(trade).not.toBeChecked()
  await expect(checks).not.toBeChecked()
  await expect(notes).toHaveValue('')
  await expect(button(page, 'Approve once')).toHaveCount(0)
  await expect(page.locator('body')).not.toContainText(/lunch|food|Private guest list/i)
  await trade.check()
  await expect(demo).toHaveValue('media-console')
})

test('L1 · kitchen settings and buffet jobs reopen independently and never replace a baseline', async ({ page, context }) => {
  await page.goto('/')
  await expect(button(page, 'Save estimate')).toBeEnabled()
  const requests: string[] = []
  page.on('request', request => requests.push(request.url()))
  await context.setOffline(true)
  await confirmAction(page, 'Switch to catering')
  const portions = page.getByLabel('Portions', { exact: true })
  const hours = page.getByLabel('Usable kitchen hours')
  const funds = page.getByLabel('Available funds')
  const capacity = page.getByRole('textbox', { name: 'Service capacity' })
  const decision = page.locator('.decision h2')
  await capacity.fill('65')
  await portions.fill('bad')
  await expect(button(page, 'Save estimate')).toBeDisabled()
  await button(page, 'Save shop settings').click()
  await expect(button(page, 'Reopen settings')).toBeEnabled()
  expect((await records(page))[0]).toEqual({
    id: 1, templateId: 'buffet', templateVersion: 1, shopVersion: 1, formulaVersion: 1, trade: 'catering',
    shop: { capacity: 65, ingredientCents: 800, rateCents: 3000, marginFloorPercent: '15' }, estimate: null,
  })
  await portions.fill('61')
  await hours.fill('10')
  await funds.fill('388')
  await expect(decision).toHaveText('Yes')
  await button(page, 'Save estimate').click()
  await expect(button(page, 'Reopen estimate')).toBeEnabled()
  const original = (await records(page))[1]
  expect(original.estimate.costs).toEqual([
    { id: 'ingredients', cents: 48800 }, { id: 'labour', cents: 30000 }, { id: 'overhead', cents: 5400 },
  ])
  await confirmAction(page, 'Reopen settings')
  await expect(capacity).toHaveValue('65')
  await expect(portions).toHaveValue('60')
  await expect(hours).toHaveValue('')
  await expect(funds).toHaveValue('')
  await expect(decision).toHaveText('Needs review')
  await confirmAction(page, 'Switch to woodworking')
  await confirmAction(page, 'Reopen estimate')
  await expect(portions).toHaveValue('61')
  await expect(hours).toHaveValue('')
  await expect(funds).toHaveValue('')
  await expect(page.getByLabel('Deposit amount')).toHaveValue('400')
  await funds.fill('388')
  await expect(decision).toHaveText('Needs review')
  await hours.fill('10')
  await expect(decision).toHaveText('Yes')
  await page.getByLabel('Client offer').fill('')
  await button(page, 'Save estimate').click()
  await expect(button(page, 'Reopen estimate')).toHaveCount(2)
  const all = await records(page)
  expect(all[1]).toEqual(original)
  expect(all[2].estimate).toMatchObject({ priceCents: 99100, job: { offerCents: null } })
  await page.evaluate(() => localStorage.setItem('unrelated', 'kept'))
  await confirmAction(page, 'Clear all saved data')
  await expect(button(page, 'Clear all saved data')).toHaveCount(0)
  expect(await records(page)).toEqual([])
  expect(await page.evaluate(() => localStorage.getItem('unrelated'))).toBe('kept')
  expect(requests).toEqual([])
})

async function replaceRecord(page: Page, saved: object) {
  await page.evaluate(({ name, record }) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open(name)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction('records', 'readwrite')
      tx.objectStore('records').put(record)
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
      db.close()
    }
  }), { name: metadata.storageId, record: saved })
}

test('L1 · incompatible records stay intact alongside readable data', async ({ page }) => {
  await page.goto('/')
  await button(page, 'Save estimate').click()
  await expect(button(page, 'Reopen estimate')).toBeEnabled()
  const [original] = await records(page)
  await replaceRecord(page, { ...original, formulaVersion: 99 })
  await page.reload()
  await expect(button(page, 'Reopen estimate')).toBeDisabled()
  await expect(page.locator('#saved')).toContainText('Incompatible')
  await page.getByLabel('Client offer').fill('19660')
  await button(page, 'Save estimate').click()
  await expect(button(page, 'Reopen estimate').nth(1)).toBeEnabled()
  expect((await records(page))[0]).toEqual({ ...original, formulaVersion: 99 })
  await confirmAction(page, 'Clear all saved data')
  await expect(page.locator('.saved-row')).toHaveCount(0)
})

test('L1 · an aborted write and unavailable storage leave offline estimating usable', async ({ page, context }) => {
  await page.goto('/')
  await button(page, 'Save estimate').click()
  await expect(button(page, 'Reopen estimate')).toBeEnabled()
  const before = await records(page)
  await page.evaluate(() => {
    const add = IDBObjectStore.prototype.add
    IDBObjectStore.prototype.add = function (value) {
      const request = add.call(this, value)
      request.onsuccess = () => this.transaction.abort()
      return request
    }
  })
  await button(page, 'Save estimate').click()
  await expect(page.locator('#saved')).toContainText('No changes saved')
  expect(await records(page)).toEqual(before)
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('Unavailable', 'SecurityError') } })
  })
  await page.reload()
  await expect(page.locator('#saved')).toContainText('without saving')
  await context.setOffline(true)
  await page.getByLabel('Delivery window').selectOption('4')
  await page.getByLabel('Client offer').fill('19660')
  await confirmHours(page)
  await expect(page.locator('.decision h2')).toHaveText('Yes')
  await expect(button(page, 'Save shop settings')).toBeDisabled()
  await button(page, 'Refresh saved list').click()
  await expect(page.locator('#saved')).toContainText('No changes saved')
  await page.getByLabel('Available funds').fill('0')
  await expect(page.locator('.decision h2')).toHaveText('No')
  await confirmAction(page, 'Switch to catering')
  await expect(page.locator('.decision h2')).toHaveText('Yes')
})

for (const first of ['stock', 'offer']) {
  test(`L1 · reopened settings discard incompatible sample dates with ${first} entered first`, async ({ page }) => {
    await page.goto('/')
    const stock = page.getByLabel('Walnut on hand')
    const offer = page.getByLabel('Client offer')
    const payment = page.getByLabel('Walnut payment day')
    const decision = page.locator('.decision h2')
    await stock.fill('23')
    await button(page, 'Save shop settings').click()
    await expect(button(page, 'Reopen settings')).toBeEnabled()
    await page.reload()
    await confirmAction(page, 'Reopen settings')

    if (first === 'offer') await offer.fill('19660')
    await stock.pressSequentially('24')
    if (first === 'stock') await offer.fill('19660')
    await page.getByLabel('Delivery window').selectOption('4')
    await confirmHours(page)
    await page.getByLabel('Materials payment day').fill('0')
    await page.getByLabel('Available funds').fill('6712')
    await expect(decision).toHaveText('Needs review')
    await expect(page.getByLabel('Walnut invoice day')).toHaveValue('')
    await expect(payment).toHaveValue('')

    await payment.fill('0')
    await expect(decision).toHaveText('No')
    await expect(page.getByLabel('Job funding')).toContainText('$824.00 short')
    await payment.fill('1')
    await expect(decision).toHaveText('Yes')
  })
}

test('L1 · reopened settings keep sample dates for a matching walnut order', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Labour rate').fill('60')
  await button(page, 'Save shop settings').click()
  await confirmAction(page, 'Reopen settings')
  await page.getByLabel('Walnut on hand').pressSequentially('24')
  await expect(page.getByLabel('Walnut invoice day')).toHaveValue('1')
  await expect(page.getByLabel('Walnut payment day')).toHaveValue('1')
})

for (const entry of ['typing', 'pasting']) {
  test(`L1 · ${entry} stock cannot restore dates after the walnut requirement changes`, async ({ page, context }) => {
    await page.goto('/')
    const needed = page.getByLabel('Walnut needed')
    const stock = page.getByLabel('Walnut on hand')
    const payment = page.getByLabel('Walnut payment day')
    const funds = page.getByLabel('Available funds')
    const decision = page.locator('.decision h2')
    await page.getByLabel('Delivery window').selectOption('4')
    await page.getByLabel('Client offer').fill('19660')
    await payment.fill('36')
    await funds.fill('4024')
    await confirmHours(page)
    await expect(decision).toHaveText('Yes')
    await button(page, 'Save estimate').click()
    await confirmAction(page, 'Reopen estimate')

    await needed.fill('85')
    await needed.fill('80')
    if (entry === 'typing') {
      await stock.pressSequentially('24')
    } else {
      await context.grantPermissions(['clipboard-read', 'clipboard-write'])
      await page.evaluate(() => navigator.clipboard.writeText('24'))
      await stock.press('ControlOrMeta+v')
    }
    await expect(stock).toHaveValue('24')
    await confirmHours(page)
    await funds.fill('4024')
    await expect(decision).toHaveText('Needs review')
    await expect(payment).toHaveValue('')
    await expect(page.getByLabel('Walnut invoice day')).toHaveValue('')
    await payment.fill('1')
    await expect(decision).toHaveText('No')
    await expect(page.getByLabel('Job funding')).toContainText('$2,688.00 short')
  })
}

test('L1 · tabbing through empty stock preserves unchanged terms for the first typed confirmation', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Delivery window').selectOption('4')
  await page.getByLabel('Client offer').fill('19660')
  await page.getByLabel('Walnut supplier terms').selectOption('prepayment')
  const day = page.getByLabel('Walnut prepayment day')
  await day.fill('3')
  await confirmHours(page)
  await button(page, 'Save estimate').click()
  await confirmAction(page, 'Reopen estimate')
  const stock = page.getByLabel('Walnut on hand')
  await stock.press('Tab')
  await expect(stock).not.toBeFocused()
  await expect(stock).toHaveValue('')
  await stock.pressSequentially('24')
  await expect(day).toHaveValue('3')
  await confirmHours(page)
  await page.getByLabel('Available funds').fill('9000')
  await expect(page.locator('.decision h2')).toHaveText('Yes')
  await stock.fill('23')
  await stock.fill('24')
  await expect(day).toHaveValue('')
  await expect(page.locator('.decision h2')).toHaveText('Needs review')
})

test('L1 · the working copy displays exact cents at the supported limit', async ({ page }) => {
  await page.goto('/')
  const offer = page.getByLabel('Client offer')
  await offer.fill('90071992547409.91')
  await button(page, 'Save estimate').click()
  await confirmAction(page, 'Reopen estimate')
  await expect(offer).toHaveValue('90071992547409.91')
})

async function recordBuffetCosts(page: Page) {
  await page.goto('/')
  await confirmAction(page, 'Switch to catering')
  await page.getByLabel('Customer notes').fill('Private')
  await button(page, 'Save estimate').click()
  await button(page, 'Record actual costs').click()
  const [original] = await records(page)
  await page.getByLabel('Completion date').fill('2024-02-29')
  await page.getByLabel('Scope changed').selectOption('no')
  await page.getByLabel('Actual ingredients').fill('0480.00')
  await page.getByLabel('Actual labour').fill('300')
  expect(await records(page)).toEqual([original])
  await button(page, 'Save actual costs').click()
  await expect(button(page, 'Edit actual costs')).toBeEnabled()
  return original
}

test('L2 · one structured actual per estimate, with independent and linked deletion', async ({ page }) => {
  const original = await recordBuffetCosts(page)
  const actual = {
    version: 1, completionDate: '2024-02-29', scopeChanged: false,
    costs: [{ id: 'ingredients', cents: 48000 }, { id: 'labour', cents: 30000 }, { id: 'overhead', cents: 5400 }],
  }
  expect(await records(page)).toEqual([{ ...original, actual }])
  await button(page, 'Edit actual costs').click()
  await page.getByLabel('Actual ingredients').fill('500')
  await button(page, 'Save changes').click()
  await expect(page.locator('.saved-row')).toContainText('Overrun +$20.00')
  actual.costs[0].cents = 50000
  expect(await records(page)).toEqual([{ ...original, actual }])
  await page.reload()
  const release = await holdRead(page)
  await confirmAction(page, 'Delete actual costs')
  await expect(page.locator('#saved [aria-live]')).toContainText('Deleting')
  expect(await guardsNavigation(page)).toBe(true)
  await button(page, 'Switch to catering').click()
  await expect(page.locator('#saved [aria-live]')).toBeFocused()
  await release.evaluate(finish => finish())
  await expect(button(page, 'Record actual costs')).toBeEnabled()
  expect(await records(page)).toEqual([original])
  for (const action of ['Delete estimate', 'Clear all saved data']) {
    await button(page, 'Record actual costs').click()
    await page.getByLabel('Actual labour').fill('10')
    await button(page, 'Save actual costs').click()
    await expect(button(page, 'Edit actual costs')).toBeEnabled()
    await confirmAction(page, action)
    await expect(page.locator('.saved-row')).toHaveCount(0)
    await page.reload()
    await expect(button(page, 'Save estimate')).toBeEnabled()
    expect(await records(page)).toEqual([])
    if (action === 'Delete estimate') await button(page, 'Save estimate').click()
  }
})

test('L2 · aborted writes leave the actual, estimate and current decision intact', async ({ page }) => {
  await recordBuffetCosts(page)
  const before = await records(page)
  await abortWrites(page)
  await button(page, 'Edit actual costs').click()
  await page.getByLabel('Actual labour').fill('700')
  await button(page, 'Save changes').click()
  await expect(page.locator('#saved')).toContainText('Actual costs were not saved')
  await expect(page.getByLabel('Actual labour')).toHaveValue('700')
  await button(page, 'Cancel').click()
  await confirmAction(page, 'Delete actual costs')
  await expect(page.locator('#saved')).toContainText('Deletion could not be confirmed')
  await expect(page.locator('.decision h2')).toHaveText('Yes')
  await page.reload()
  await expect(page.locator('.saved-row')).toContainText('On estimate $0.00')
  expect(await records(page)).toEqual(before)
})

test('L2 · an incompatible actual stays isolated from a readable baseline', async ({ page }) => {
  await recordBuffetCosts(page)
  const [saved] = await records(page)
  saved.actual.version = 99
  await replaceRecord(page, saved)
  await page.reload()
  await expect(page.locator('.saved-row')).toContainText('Excluded · Incompatible or unreadable actual costs')
  await expect(page.locator('.saved-row')).not.toContainText('walnut charge unconfirmed')
  await expect(button(page, 'Edit actual costs')).toHaveCount(0)
  await expect(button(page, 'Record actual costs')).toHaveCount(0)
  await confirmAction(page, 'Reopen estimate')
  await expect(page.getByRole('region', { name: 'Historical estimate' })).toContainText('$834.00')
  expect(await records(page)).toEqual([saved])
  await confirmAction(page, 'Delete estimate')
  await expect(page.locator('.saved-row')).toHaveCount(0)
})

test('L2 · incompatible actual costs keep the reason for a provisional estimate visible', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Import unit price').fill('0')
  await button(page, 'Save estimate').click()
  const row = page.locator('.saved-row')
  const reason = 'walnut charge unconfirmed when estimated'
  await expect(row).toContainText(reason)
  const [saved] = await records(page)
  saved.actual = { version: 99, completionDate: '2024-02-29', scopeChanged: false, costs: saved.estimate.costs }
  await replaceRecord(page, saved)
  await page.reload()

  await expect(row).toContainText('Excluded · Incompatible or unreadable actual costs. Original kept.')
  await expect(row).toContainText(reason)
  await expect(button(page, 'Edit actual costs')).toHaveCount(0)
  expect(await records(page)).toEqual([saved])
})
