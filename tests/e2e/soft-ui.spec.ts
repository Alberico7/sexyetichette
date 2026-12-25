/**
 * Interfaccia più morbida: aspetto, controlli e «Annulla» dopo «Elimina».
 * I movimenti sono in motion.spec.ts. Vedi docs/2026-12-25-interfaccia-morbida.md.
 */
import type { Page } from '@playwright/test';
import { connectSimulated, expect, noHorizontalScroll, test, writeText, type SimWindow } from './helpers';

const removeButton = (page: Page) => page.getByRole('button', { name: 'Elimina', exact: true });

/** Testi dell'etichetta, nell'ordine di disegno. */
const labelIds = (page: Page) =>
  page.evaluate(() => {
    const stage = (window as unknown as SimWindow).__sim.labelStage as {
      findOne(s: string): { getChildren(): { getAttrs(): Record<string, unknown> }[] };
    };
    return stage
      .findOne('.content')
      .getChildren()
      .map((g) => JSON.stringify(g.getAttrs()));
  });

test('«Elimina» → «Annulla»: il testo torna com’era, allo stesso posto', async ({ page }) => {
  await connectSimulated(page, { waitForRoll: true });
  await writeText(page, 'Primo');
  await writeText(page, 'Secondo');
  // Seleziona il primo testo dallo store: i due sono sovrapposti.
  await expect.poll(async () => (await labelIds(page)).length).toBe(2);
  const before = await labelIds(page);
  for (let i = 0; i < 3; i++) {
    await removeButton(page).tap();
    await expect(page.getByTestId('toast')).toContainText('Eliminato');
    await expect.poll(async () => (await labelIds(page)).length).toBe(1);
    await page.getByTestId('toast-action').tap();
    await expect(page.getByTestId('toast')).toHaveCount(0);
    await expect.poll(() => labelIds(page), `giro ${i + 1}`).toEqual(before);
  }
  await page.getByTestId('edit-selected').tap();
  await expect(page.getByTestId('text-input')).toHaveValue('Secondo');
});

test('«Elimina» dal pannello del testo: con un testo vuoto niente «Annulla»', async ({ page }) => {
  await connectSimulated(page, { waitForRoll: true });
  await page.getByTestId('add-text').tap();
  await page.getByRole('button', { name: 'Elimina il testo' }).tap();
  await expect(page.getByTestId('text-panel')).toHaveCount(0);
  await expect(page.getByTestId('toast')).toHaveCount(0);

  await page.getByTestId('add-text').tap();
  await page.keyboard.type('Pieno');
  await page.getByRole('button', { name: 'Elimina il testo' }).tap();
  await expect(page.getByTestId('toast-action')).toHaveText('Annulla');
  // Aprire un pannello toglie il messaggio.
  await page.getByTestId('open-recent').tap();
  await expect(page.getByTestId('toast')).toHaveCount(0);
});

test('interruttore «Bianco su nero» e pastiglia dei segmenti', async ({ page }) => {
  await connectSimulated(page, { waitForRoll: true });
  await writeText(page, 'Prova');
  await page.getByTestId('edit-selected').tap();
  await page.getByTestId('more-options').locator('summary').tap();
  const invert = page.getByTestId('invert');
  await expect(invert).toHaveAttribute('aria-pressed', 'false');
  await invert.tap();
  await expect(invert).toHaveAttribute('aria-pressed', 'true');

  // La pastiglia sta esattamente sotto la scelta attiva.
  const group = page.getByRole('group', { name: 'Allineamento orizzontale' });
  for (const [i, name] of ['Sinistra', 'Centro', 'Destra'].entries()) {
    await group.getByRole('button', { name }).tap();
    const offset = await group.evaluate((g, index) => {
      const pill = getComputedStyle(g, '::before');
      const button = g.children[index] as HTMLElement;
      return {
        x: 3 + new DOMMatrix(pill.transform).m41 - button.offsetLeft,
        width: parseFloat(pill.width) - button.offsetWidth,
      };
    }, i);
    expect(Math.abs(offset.x), `${name}: posizione`).toBeLessThan(1.5);
    expect(Math.abs(offset.width), `${name}: larghezza`).toBeLessThan(1.5);
  }
});

test('pannello del testo non più alto di prima (360 punti), fascia sopra la casella sottile', async ({ page }) => {
  await connectSimulated(page, { waitForRoll: true });
  await page.getByTestId('add-text').tap();
  await page.keyboard.type('Zucchero ⌀ 8');
  const panel = (await page.getByTestId('text-panel').boundingBox())!;
  const input = (await page.getByTestId('text-input').boundingBox())!;
  expect(panel.height).toBeLessThanOrEqual(361);
  expect(input.y - panel.y).toBeLessThanOrEqual(13.5);
});

/**
 * Arial al posto del font di sistema, che sul CI (DejaVu Sans) è molto più largo di quello dei telefoni.
 * Arial è un po' più largo di Roboto (Android); su Linux lo sostituisce Liberation Sans, con le stesse misure.
 */
const PHONE_LIKE_FONT = ":root { font-family: 'Etichettatrice Diametro UI', Arial, 'Liberation Sans' !important; }";

for (const width of [412, 390, 384, 360]) {
  test.describe(`schermo largo ${width}`, () => {
    test.use({ viewport: { width, height: 800 }, screen: { width, height: 800 } });
    test('scritte intere nella barra in basso', async ({ page }) => {
      await connectSimulated(page, { waitForRoll: true });
      await page.addStyleTag({ content: PHONE_LIKE_FONT });
      const cut = () =>
        page.evaluate(() =>
          [...document.querySelectorAll('nav.actions button, .dock-actions button')]
            .filter((b) => b.scrollWidth > b.clientWidth)
            .map((b) => b.textContent.trim()),
        );
      expect(await cut(), 'niente selezionato').toEqual([]);
      await page.getByTestId('add-text').tap();
      await page.keyboard.type('Prova');
      expect(await cut(), 'pannello del testo').toEqual([]);
      await page.getByTestId('text-done').tap();
      await expect(page.getByTestId('edit-selected')).toBeVisible();
      expect(await cut(), 'testo selezionato').toEqual([]);
      await noHorizontalScroll(page);
    });
  });
}

test.describe('schermo basso', () => {
  test.use({ viewport: { width: 412, height: 560 }, screen: { width: 412, height: 915 } });
  test('anteprima: «Stampa» in vista senza scorrere e fino in fondo', async ({ page }) => {
    await connectSimulated(page, { waitForRoll: true });
    await writeText(page, 'Basso');
    await page.getByTestId('open-preview').tap();
    await expect(page.getByTestId('preview-canvas')).toBeVisible();
    const print = page.getByTestId('print-button');
    await expect(print).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: 'Scura' }).scrollIntoViewIfNeeded();
    // In fondo allo scorrimento la densità resta sopra «Stampa», non coperta.
    await page.locator('.sheet-body').evaluate((b) => (b.scrollTop = b.scrollHeight));
    const density = (await page.getByRole('group', { name: 'Densità di stampa' }).boundingBox())!;
    const button = (await print.boundingBox())!;
    expect(density.y + density.height).toBeLessThanOrEqual(button.y);
    await expect(print).toBeInViewport({ ratio: 1 });
  });
});
