/**
 * Anteprima, diagnostica e tema: icone a linea, a una sola tinta, con il colore del testo
 * del pulsante, al posto di emoji e caratteri. Vedi docs/2026-12-05-icone-monocromatiche.md.
 */
import type { Locator } from '@playwright/test';
import { test, expect } from './helpers';

/** Emoji e caratteri usati prima per queste icone. */
const OLD_SYMBOLS = /[\u{1F000}-\u{1FFFF}☀◐☾]/u;

async function checkIcon(button: Locator, icon: string) {
  const svg = button.locator('svg');
  await expect(svg).toHaveCount(1);
  await expect(svg).toHaveAttribute('data-icon', icon);
  expect(await button.textContent()).not.toMatch(OLD_SYMBOLS);
  // Il tratto ha lo stesso colore del testo del pulsante; niente riempimento (salvo la metà piena del tema automatico).
  const { stroke, fill, color } = await button.evaluate((b) => {
    const s = getComputedStyle(b.querySelector('svg')!);
    return { stroke: s.stroke, fill: s.fill, color: getComputedStyle(b).color };
  });
  expect(stroke).toBe(color);
  expect(fill).toBe('none');
}

for (const scheme of ['light', 'dark'] as const) {
  test(`tema ${scheme === 'light' ? 'chiaro' : 'scuro'}: anteprima, diagnostica e tema con icone a una tinta`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/?sim');
    const preview = page.getByRole('button', { name: 'Anteprima' });
    const diagnostics = page.getByRole('button', { name: 'Diagnostica' });
    const theme = page.getByTestId('theme-toggle');
    await checkIcon(preview, 'eye');
    await checkIcon(diagnostics, 'wrench');
    await checkIcon(theme, 'theme-auto');
    await expect(theme).toHaveAccessibleName(/^Tema: /);
  });
}

test('il pulsante del tema cambia icona: automatico → sole → luna', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/?sim');
  const theme = page.getByTestId('theme-toggle');
  for (const [pref, icon] of [
    ['auto', 'theme-auto'],
    ['light', 'sun'],
    ['dark', 'moon'],
  ] as const) {
    await expect(theme).toHaveAttribute('data-theme-pref', pref);
    await checkIcon(theme, icon);
    await theme.tap();
  }
  await expect(theme).toHaveAttribute('data-theme-pref', 'auto');
});
