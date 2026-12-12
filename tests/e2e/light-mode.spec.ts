/**
 * Modo leggero per i dispositivi con poca memoria: scelta nella Diagnostica (scheda «Dispositivo»),
 * niente dettatura, editor a 1 pixel per pixel. Vedi docs/2026-12-12-modo-leggero.md.
 */
import type { Page } from '@playwright/test';
import { test, expect, noHorizontalScroll, type SimWindow } from './helpers';

/** Memoria dichiarata dal browser (`navigator.deviceMemory`); `null` = non dichiarata. */
async function declareMemory(page: Page, gb: number | null) {
  await page.addInitScript((v) => {
    Object.defineProperty(Navigator.prototype, 'deviceMemory', { configurable: true, get: () => v ?? undefined });
  }, gb);
}

/** Dettatura simulata con il modello già «scaricato»: si prepara all'apertura del pannello. */
async function voiceDownloaded(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as SimWindow).__sim = { voice: { downloaded: true } };
  });
}

async function openDevice(page: Page) {
  await page.getByTestId('bar-diagnostics').tap();
  await page.getByTestId('diag-tab-device').tap();
  await expect(page.getByTestId('device-settings')).toBeVisible();
}

async function closeSheet(page: Page) {
  await page.getByRole('button', { name: 'Chiudi', exact: true }).first().tap();
}

async function chooseLight(page: Page, choice: 'auto' | 'sempre' | 'mai') {
  await openDevice(page);
  await page.getByTestId(`light-${choice}`).tap();
  await expect(page.getByTestId(`light-${choice}`)).toHaveAttribute('aria-pressed', 'true');
  await closeSheet(page);
}

/** Pixel del canvas dell'editor per pixel CSS. */
const editorRatio = (page: Page) =>
  page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('[data-testid=editor] canvas')!;
    return c.width / parseFloat(c.style.width);
  });

const voiceOpen = (page: Page) => page.evaluate(() => (window as unknown as SimWindow).__sim.voice?.open ?? 0);

test('2 GB dichiarati: acceso da solo, niente microfono, editor a 1 pixel per pixel', async ({ page }) => {
  await declareMemory(page, 2);
  await page.goto('/?sim');
  await expect(page.locator('html')).toHaveAttribute('data-leggero', '');
  await expect.poll(() => editorRatio(page)).toBe(1);

  await page.getByTestId('add-text').tap();
  await expect(page.getByTestId('text-panel')).toBeVisible();
  await expect(page.getByTestId('dictate')).toHaveCount(0);
  // La casella prende tutta la riga.
  const row = await page.getByTestId('text-input').evaluate((t) => {
    const r = t.closest('.text-row')!.getBoundingClientRect();
    return { row: r.width, box: t.getBoundingClientRect().width };
  });
  expect(row.row - row.box).toBeLessThan(4);
  await page.keyboard.type('Tubo');
  await page.getByTestId('text-done').tap();

  await openDevice(page);
  await expect(page.getByTestId('light-auto')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('light-status')).toHaveText('Acceso: il browser dichiara 2 GB di memoria.');
  await noHorizontalScroll(page);
});

test('8 GB dichiarati: spento, il microfono c’è e l’editor è a 2 pixel per pixel', async ({ page }) => {
  await declareMemory(page, 8);
  await page.goto('/?sim');
  await expect(page.locator('html')).not.toHaveAttribute('data-leggero');
  // Pixel 7a: densità 2,625, l'editor si ferma a 2.
  await expect.poll(() => editorRatio(page)).toBe(2);
  await page.getByTestId('add-text').tap();
  await expect(page.getByTestId('dictate')).toBeVisible();
});

test('memoria non dichiarata: spento; «Sempre» lo accende e la scelta resta dopo la ricarica', async ({ page }) => {
  await declareMemory(page, null);
  await page.goto('/?sim');
  await openDevice(page);
  await expect(page.getByTestId('light-status')).toHaveText('Spento: il browser non dichiara la memoria.');
  await page.getByTestId('light-sempre').tap();
  await expect(page.getByTestId('light-status')).toHaveText('Acceso: il browser non dichiara la memoria.');
  await closeSheet(page);
  // Si ridisegna subito a 1 pixel per pixel, senza ricaricare.
  await expect.poll(() => editorRatio(page)).toBe(1);

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-leggero', '');
  await openDevice(page);
  await expect(page.getByTestId('light-sempre')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('light-mai').tap();
  await closeSheet(page);
  await expect(page.locator('html')).not.toHaveAttribute('data-leggero');
  await expect.poll(() => editorRatio(page)).toBe(2);
  await page.getByTestId('add-barcode').tap();
  await expect(page.getByTestId('barcode-panel')).toBeVisible();
  await expect(page.getByTestId('dictate')).toBeVisible();
});

test('acceso e spento 3 volte: la dettatura si chiude ogni volta e non si accumula niente', async ({ page }) => {
  await declareMemory(page, 8);
  await voiceDownloaded(page);
  await page.goto('/?sim');
  const cdp = await page.context().newCDPSession(page);
  // Il browser libera gli elementi tolti con calma: più pulizie distanziate, poi si contano.
  const counters = async () => {
    for (let k = 0; k < 8; k++) {
      await cdp.send('HeapProfiler.collectGarbage');
      await page.waitForTimeout(300);
    }
    const c = await cdp.send('Memory.getDOMCounters');
    return { nodes: c.nodes, listeners: c.jsEventListeners };
  };

  const seen: { nodes: number; listeners: number }[] = [];
  for (let i = 0; i < 3; i++) {
    // Modo leggero spento: aprendo il pannello del testo la dettatura si prepara (un motore aperto).
    await page.getByTestId('add-text').tap();
    await expect(page.getByTestId('dictate')).toBeVisible();
    await expect.poll(() => voiceOpen(page), `giro ${i + 1}: dettatura pronta`).toBe(1);
    await page.getByTestId('text-done').tap();

    // Acceso: il motore si chiude.
    await chooseLight(page, 'sempre');
    await expect.poll(() => voiceOpen(page), `giro ${i + 1}: dettatura chiusa`).toBe(0);
    await page.getByTestId('add-text').tap();
    await expect(page.getByTestId('dictate')).toHaveCount(0);
    await page.getByTestId('text-done').tap();
    expect(await voiceOpen(page), 'nel modo leggero non si riapre').toBe(0);

    await chooseLight(page, 'mai');
    seen.push(await counters());
  }
  expect(await page.evaluate(() => (window as unknown as SimWindow).__sim.voice?.released)).toBe(3);
  // Stessi elementi e ascoltatori a ogni giro.
  expect(seen[1], 'secondo giro come il primo').toEqual(seen[0]);
  expect(seen[2], 'terzo giro come il primo').toEqual(seen[0]);
});
