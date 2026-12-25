/**
 * Movimenti dell'interfaccia: apertura e chiusura animate, pannelli trascinati con il dito.
 * Gli altri test girano con «riduci movimento» (playwright.config.ts).
 * Vedi docs/2026-12-25-interfaccia-morbida.md.
 */
import type { CDPSession, Locator, Page } from '@playwright/test';
import { connectSimulated, expect, test, writeText } from './helpers';

test.use({ contextOptions: { reducedMotion: 'no-preference' } });

const sheet = (page: Page, name: string) => page.getByRole('dialog', { name });

/** Il pannello è fermo al suo posto (nessuna animazione in corso, nessuno spostamento). */
async function settled(panel: Locator): Promise<void> {
  await expect
    .poll(() =>
      panel.evaluate((el) => {
        const t = getComputedStyle(el).transform;
        return el.getAnimations().length === 0 && (t === 'none' || new DOMMatrix(t).m42 === 0);
      }),
    )
    .toBe(true);
}

/** Trascinamento con un dito vero (eventi touch del browser). `end` decide come finisce. */
async function drag(
  page: Page,
  from: Locator,
  distance: number,
  opts: { steps?: number; stepMs?: number; holdMs?: number; end?: 'touchEnd' | 'touchCancel' } = {},
): Promise<void> {
  const { steps = 10, stepMs = 16, holdMs = 0, end = 'touchEnd' } = opts;
  const cdp: CDPSession = await page.context().newCDPSession(page);
  const box = (await from.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= steps; i++) {
    await page.waitForTimeout(stepMs);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y + (distance * i) / steps }],
    });
  }
  if (holdMs) await page.waitForTimeout(holdMs);
  await cdp.send('Input.dispatchTouchEvent', { type: end, touchPoints: [] });
  await cdp.detach();
}

test('pannello trascinato: corto torna su, lungo si chiude, interrotto torna su', async ({ page }) => {
  await connectSimulated(page, { waitForRoll: true });
  await page.getByTestId('media-chip').tap();
  const panel = sheet(page, 'Formato etichetta');
  const handle = page.getByTestId('sheet-handle');
  await settled(panel);

  await drag(page, handle, 80, { holdMs: 200 });
  await settled(panel);
  await expect(panel).toBeVisible();

  await drag(page, handle, 500, { end: 'touchCancel' });
  await settled(panel);
  await expect(panel).toBeVisible();

  await drag(page, handle, 400, { holdMs: 200 });
  await expect(panel).toHaveCount(0);
  // «Indietro» non resta «a vuoto»: il pannello si riapre e si chiude ancora.
  await page.getByTestId('media-chip').tap();
  await settled(panel);
  await page.goBack();
  await expect(panel).toHaveCount(0);
  await expect(page.getByTestId('media-chip')).toBeVisible();
});

test('colpo veloce verso il basso: si chiude anche se corto', async ({ page }) => {
  await connectSimulated(page, { waitForRoll: true });
  await page.getByTestId('media-chip').tap();
  const panel = sheet(page, 'Formato etichetta');
  await settled(panel);
  await drag(page, page.getByTestId('sheet-handle'), 120, { steps: 3, stepMs: 5 });
  await expect(panel).toHaveCount(0);
});

test('pannello chiuso mentre il dito lo tiene: poi si riapre, si muove e si trascina ancora', async ({ page }) => {
  await connectSimulated(page, { waitForRoll: true });
  await page.getByTestId('media-chip').tap();
  const panel = sheet(page, 'Formato etichetta');
  const handle = page.getByTestId('sheet-handle');
  await settled(panel);
  const box = (await handle.boundingBox())!;
  const point = { x: box.x + 60, y: box.y + 20 };
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: point.x, y: point.y + 40 }] });
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

  await page.getByTestId('media-chip').tap();
  await expect(panel).not.toHaveClass(/dragging/);
  await settled(panel);
  await drag(page, handle, 400, { holdMs: 200 });
  await expect(panel).toHaveCount(0);
});

test('pannello del testo che scende: la tastiera si chiude subito, non a movimento finito', async ({ page }) => {
  await connectSimulated(page, { waitForRoll: true });
  await page.getByTestId('add-text').tap();
  await page.keyboard.type('Via');
  await settled(page.getByTestId('text-panel'));
  await expect(page.getByTestId('text-input')).toBeFocused();
  // All'inizio della discesa la casella non deve essere più attiva.
  await page.evaluate(() => {
    const dock = document.querySelector('.dock')!;
    new MutationObserver((_, observer) => {
      if (!dock.classList.contains('dock-leave-active')) return;
      observer.disconnect();
      (window as unknown as { __active: string }).__active = document.activeElement!.tagName;
    }).observe(dock, { attributes: true, attributeFilter: ['class'] });
  });
  await drag(page, page.getByTestId('dock-handle'), 200, { holdMs: 200 });
  await expect(page.getByTestId('text-panel')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __active?: string }).__active)).toBe('BODY');
});

test('maniglia del pannello del testo: si prende in tutta la fascia, senza rubare tocchi alla casella e all’etichetta', async ({
  page,
}) => {
  await connectSimulated(page, { waitForRoll: true });
  await page.getByTestId('add-text').tap();
  await page.keyboard.type('Presa');
  await settled(page.getByTestId('text-panel'));
  await page.evaluate(() => {
    addEventListener(
      'pointerdown',
      (e) =>
        ((window as unknown as { __hit: string }).__hit =
          (e.target as Element).className || (e.target as Element).tagName),
      true,
    );
  });
  const cdp = await page.context().newCDPSession(page);
  const panel = (await page.getByTestId('text-panel').boundingBox())!;
  const input = (await page.getByTestId('text-input').boundingBox())!;
  /** Dove finisce un tocco con un polpastrello largo 24 px (il browser può spostarlo su un vicino). */
  const hit = async (x: number, y: number) => {
    const point = { x, y, radiusX: 12, radiusY: 12 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    return page.evaluate(() => (window as unknown as { __hit: string }).__hit);
  };
  const middle = panel.x + panel.width / 2;
  // Alla casella restano tutte le righe: solo il suo margine vuoto in alto (8 px) può andare alla maniglia.
  for (const dy of [-10, 0, 5, 10]) expect(await hit(middle, panel.y + dy), `maniglia, ${dy} px`).toBe('handle');
  for (const dy of [8, 20, 40]) expect(await hit(middle, input.y + dy), `casella, ${dy} px`).toBe('TEXTAREA');
  // Il cerchietto più basso dell'editor sta ad almeno 16 px dal pannello.
  for (const dy of [-16, -24]) expect(await hit(middle, panel.y + dy), `etichetta, ${dy} px`).toBe('CANVAS');
});

for (const kind of ['pannello', 'pannello del testo'] as const) {
  test(`${kind} lasciato oltre la soglia: scende da dov’è il dito, non sparisce di colpo`, async ({ page }) => {
    await connectSimulated(page, { waitForRoll: true });
    await page.getByTestId(kind === 'pannello' ? 'media-chip' : 'add-text').tap();
    const selector = kind === 'pannello' ? '.sheet' : '.dock';
    await settled(page.locator(selector));
    // Posizione del pannello a ogni fotogramma, da quando comincia a uscire.
    await page.evaluate((sel) => {
      const el = document.querySelector<HTMLElement>(sel)!;
      const seen: number[] = [];
      Object.assign(window, { __exit: { seen, height: el.offsetHeight } });
      const frame = () => {
        if (!el.isConnected) return;
        if (el.closest('.panel-leave-active, .dock-leave-active'))
          seen.push(new DOMMatrix(getComputedStyle(el).transform).m42);
        requestAnimationFrame(frame);
      };
      frame();
    }, selector);
    const handle = page.getByTestId(kind === 'pannello' ? 'sheet-handle' : 'dock-handle');
    const distance = kind === 'pannello' ? 300 : 150;
    await drag(page, handle, distance, { holdMs: 200 });
    await expect(page.locator(selector)).toHaveCount(0);
    const { seen, height } = await page.evaluate(
      () => (window as unknown as { __exit: { seen: number[]; height: number } }).__exit,
    );
    const between = seen.filter((y) => y > distance + 1 && y < height - 1);
    expect(between.length, `posizioni intermedie: ${seen.map(Math.round).join(', ')}`).toBeGreaterThan(2);
  });
}

test('scorrere l’elenco non chiude il pannello', async ({ page }) => {
  await connectSimulated(page, { waitForRoll: true });
  await page.getByTestId('media-chip').tap();
  const panel = sheet(page, 'Formato etichetta');
  await settled(panel);
  const body = panel.locator('.sheet-body');
  await drag(page, body, -300);
  await expect.poll(() => body.evaluate((b) => b.scrollTop)).toBeGreaterThan(50);
  await drag(page, body, 350);
  await page.waitForTimeout(300);
  await settled(panel);
  await expect(panel).toBeVisible();
});

test('pannello del testo trascinato giù: come «Fine»; un testo vuoto si elimina', async ({ page }) => {
  await connectSimulated(page, { waitForRoll: true });
  const panel = page.getByTestId('text-panel');
  await page.getByTestId('add-text').tap();
  await expect(page.getByTestId('text-input')).toBeFocused();
  await page.keyboard.type('Resta');
  await settled(panel);
  // La pagina non è stata scorsa per raggiungere la casella mentre il pannello saliva.
  expect(await page.evaluate(() => [scrollY, document.querySelector('.app')!.scrollTop])).toEqual([0, 0]);
  await drag(page, page.getByTestId('dock-handle'), 200, { holdMs: 200 });
  await expect(panel).toHaveCount(0);
  await page.getByTestId('edit-selected').tap();
  await expect(page.getByTestId('text-input')).toHaveValue('Resta');
  await settled(panel);
  await drag(page, page.getByTestId('dock-handle'), 200, { holdMs: 200 });
  await expect(panel).toHaveCount(0);

  await page.getByTestId('add-text').tap();
  await settled(panel);
  await drag(page, page.getByTestId('dock-handle'), 200, { holdMs: 200 });
  await expect(panel).toHaveCount(0);
  await page.getByTestId('open-preview').tap();
  await expect(page.getByTestId('empty-warning')).toHaveCount(0);
  await expect(page.getByTestId('preview-canvas')).toBeVisible();
});

test('mentre un pannello scende, i tocchi passano già a quello che c’è sotto', async ({ page }) => {
  await connectSimulated(page, { waitForRoll: true });
  await writeText(page, 'Subito');
  await page.getByTestId('open-preview').tap();
  const panel = sheet(page, 'Anteprima e stampa');
  await settled(panel);
  const under = await page.evaluate(async () => {
    const button = document.querySelector<HTMLElement>('[data-testid=open-print]')!;
    const r = button.getBoundingClientRect();
    document.querySelector<HTMLElement>('.sheet .close')!.click();
    await new Promise((done) => setTimeout(done, 60));
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return { leaving: !!document.querySelector('.sheet'), hit: button.contains(hit) };
  });
  expect(under).toEqual({ leaving: true, hit: true });
  await expect(panel).toHaveCount(0);
});

test('aprire e chiudere i pannelli 3 volte, anche riaprendoli in chiusura: non si accumula niente', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await connectSimulated(page, { waitForRoll: true });
  const cdp = await page.context().newCDPSession(page);
  const counters = async () => {
    for (let k = 0; k < 5; k++) {
      await cdp.send('HeapProfiler.collectGarbage');
      await page.waitForTimeout(120);
    }
    const c = await cdp.send('Memory.getDOMCounters');
    return { nodes: c.nodes, listeners: c.jsEventListeners };
  };
  const seen: { nodes: number; listeners: number }[] = [];
  for (let i = 0; i < 3; i++) {
    for (const id of ['media-chip', 'open-recent', 'open-preview', 'open-copies', 'bar-diagnostics']) {
      // Chiuso e riaperto subito, a metà della discesa: ne resta uno solo.
      const count = await page.evaluate(async (testid) => {
        const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
        const open = () => document.querySelector<HTMLElement>(`[data-testid=${testid}]`)!.click();
        const close = () => document.querySelector<HTMLElement>('.backdrop:last-of-type .close')!.click();
        open();
        await wait(80);
        close();
        await wait(80);
        open();
        await wait(400);
        return document.querySelectorAll('.sheet').length;
      }, id);
      expect(count, `${id}, giro ${i + 1}`).toBe(1);
      await page.getByRole('button', { name: 'Chiudi', exact: true }).tap();
      await expect(page.locator('.backdrop')).toHaveCount(0);
    }
    await page.getByTestId('add-text').tap();
    await settled(page.getByTestId('text-panel'));
    await page.getByTestId('text-done').tap();
    await expect(page.getByTestId('text-panel')).toHaveCount(0);
    seen.push(await counters());
  }
  expect(seen[1]!.listeners, 'ascoltatori').toBe(seen[0]!.listeners);
  expect(seen[2]!.listeners, 'ascoltatori').toBe(seen[0]!.listeners);
  expect(seen[2]!.nodes - seen[1]!.nodes, 'elementi').toBeLessThanOrEqual(0);
});

for (const mode of ['riduci movimento', 'modo leggero'] as const) {
  test(`${mode}: nessuna transizione, i pannelli spariscono subito`, async ({ page }) => {
    if (mode === 'riduci movimento') await page.emulateMedia({ reducedMotion: 'reduce' });
    else
      await page.addInitScript(() =>
        localStorage.setItem('etichettatrice.impostazioni', JSON.stringify({ leggero: 'sempre' })),
      );
    await connectSimulated(page, { waitForRoll: true });
    if (mode === 'modo leggero') await expect(page.locator('html')).toHaveAttribute('data-leggero', '');
    await page.getByTestId('media-chip').tap();
    await expect(sheet(page, 'Formato etichetta')).toBeVisible();
    const state = await page.evaluate(async () => {
      const moving = [...document.querySelectorAll('*')].filter(
        (e) => !['0s', ''].includes(getComputedStyle(e).transitionDuration),
      ).length;
      document.querySelector<HTMLElement>('.sheet .close')!.click();
      await Promise.resolve();
      await new Promise((done) => setTimeout(done, 0));
      return { moving, left: document.querySelectorAll('.backdrop').length };
    });
    expect(state).toEqual({ moving: 0, left: 0 });
  });
}
