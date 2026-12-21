import { expect, test } from '@playwright/test'

function luminance(rgb: string) {
  const [r, g, b] = rgb.match(/^rgb\((\d+), (\d+), (\d+)\)$/)!.slice(1).map(value => {
    const channel = Number(value) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

test('resting fields stand out against the panel and their own fill, even with no offer', async ({ page }) => {
  await page.goto('/')
  const offer = page.getByLabel('Client offer')
  const fields = {
    offer,
    unit: page.locator('.numeric-input').filter({ has: offer }).locator('span'),
    delivery: page.getByLabel('Delivery window'),
    notes: page.getByLabel('Customer notes'),
  }
  for (const value of ['19660', '']) {
    await offer.fill(value)
    await offer.blur()
    for (const [name, field] of Object.entries(fields)) {
      const edge = await field.evaluate(element => {
        const style = getComputedStyle(element)
        return {
          border: style.borderRightColor,
          width: parseFloat(style.borderRightWidth),
          fill: style.backgroundColor,
          panel: getComputedStyle(element.closest('.panel')!).backgroundColor,
        }
      })
      expect(edge.width, name).toBeGreaterThan(0)
      for (const background of [edge.panel, edge.fill]) {
        const a = luminance(edge.border)
        const b = luminance(background)
        const contrast = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
        expect.soft(contrast, `${name} against ${background} with offer "${value}"`).toBeGreaterThanOrEqual(3)
      }
    }
  }
})

for (const trade of ['woodworking', 'catering']) {
  test(`keyboard link from the ${trade} verdict reaches previews without enabling them`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 710 })
    await page.goto('/')
    if (trade === 'catering') {
      page.once('dialog', dialog => dialog.accept())
      await page.getByRole('button', { name: 'Switch to catering' }).click()
    }
    const verdict = page.getByRole('region', { name: 'Job verdict' })
    const helper = page.getByRole('region', { name: 'Optional helper' })
    const before = await verdict.innerText()
    await page.getByRole('link', { name: 'View decision' }).press('Enter')
    await page.keyboard.press('Tab')
    await expect(verdict.getByRole('link', { name: 'Check payment terms' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(verdict.getByRole('link', { name: 'Go to optional helper' })).toBeFocused()
    await page.keyboard.press('Enter')
    const heading = helper.getByRole('heading', { name: 'Optional helper' })
    await expect(heading).toBeFocused()
    await expect(heading).toBeInViewport()
    await page.keyboard.press('Tab')
    const topics = helper.getByLabel('Preview trade topics')
    await expect(topics).toBeFocused()
    await expect(topics).toBeInViewport()
    await expect(topics).not.toBeChecked()
    await expect(helper.getByLabel('Preview check outcomes')).not.toBeChecked()
    await expect(helper).toContainText('No actions taken.')
    expect(await verdict.innerText()).toBe(before)
  })
}
