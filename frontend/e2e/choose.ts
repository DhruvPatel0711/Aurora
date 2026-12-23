import type { Page } from '@playwright/test'

/** Opens the app's own list called `name` and picks an option. */
export async function choose(page: Page, name: string, option: string | RegExp) {
  await page.getByRole('combobox', { name: new RegExp(`^${name}`) }).first().click()
  await page.getByRole('option', { name: option, exact: typeof option === 'string' }).click()
}
