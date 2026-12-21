import type { Page } from '@playwright/test'

// Replace only the local helper boundary. Capture every argument, including any extras.
export async function observeSuggestions(page: Page, unavailable = false) {
  const inputs: string[][] = []
  await page.exposeFunction('recordTopics', (values: string[]) => inputs.push(values))
  await page.route('**/src/suggest.ts', route => route.fulfill({
    contentType: 'text/javascript',
    body: `import { suggestTrade as suggest } from '/src/suggest.ts?original'
      export function suggestTrade(...args) {
        window.recordTopics(args.map(input => {
          // JSON alone silently drops extra named properties on an array.
          if (Array.isArray(input) && Reflect.ownKeys(input).length !== input.length + 1) return "extra field"
          return JSON.stringify(input)
        }))
        if (${unavailable}) throw new Error("private diagnostic")
        return suggest(...args)
      }`,
  }))
  return inputs
}
