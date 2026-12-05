/**
 * Grassetto vero del mini-font (⌀, ∅, ♥, ♡) nel disegno dell'etichetta: il browser non deve
 * ingrossare da solo i simboli. Vedi docs/2026-12-05-diametro-contorno-chiuso.md.
 */
import { describe, expect, it } from 'vitest';
import { getPixel, type LabelBitmap } from '@mbtech-nl/bitmap';
import { createDocument, createTextElement } from '@/model/document';
import { DIAMETER_45_SIGN, DIAMETER_SIGN, EMPTY_HEART, HEART } from '@/model/text';
import { LW550_HEAD, findMediaById } from '@/printer/media';
import { prepareLabel } from '@/render/export';
import { wireToReading } from '@/render/preview';

async function reading(text: string, bold: boolean): Promise<LabelBitmap> {
  const doc = createDocument(findMediaById('address-standard')!);
  doc.direction = 'along';
  doc.elements.push({
    ...createTextElement({ x: 10, y: 1, width: 75, height: 26 }, text),
    autoFit: false,
    fontSizePt: 48,
    fontFamily: 'sans-serif',
    bold,
    align: 'left',
  });
  const p = await prepareLabel(doc, LW550_HEAD);
  return wireToReading(p.wireBitmap, 90);
}

/** Riquadro dell'inchiostro e numero di punti neri. */
function inkBox(b: LabelBitmap) {
  let [x1, y1, x2, y2, n] = [Infinity, Infinity, -1, -1, 0];
  for (let y = 0; y < b.heightPx; y++)
    for (let x = 0; x < b.widthPx; x++)
      if (getPixel(b, x, y)) {
        n++;
        x1 = Math.min(x1, x);
        x2 = Math.max(x2, x);
        y1 = Math.min(y1, y);
        y2 = Math.max(y2, y);
      }
  return { w: x2 - x1 + 1, h: y2 - y1 + 1, n };
}

describe('grassetto vero del mini-font (docs/2026-12-05-diametro-contorno-chiuso.md)', () => {
  it.each([
    ['⌀', DIAMETER_SIGN],
    ['∅', DIAMETER_45_SIGN],
    ['♡', EMPTY_HEART],
  ])('%s in grassetto: stesso ingombro del normale, tratto più spesso', async (_, sign) => {
    const normal = inkBox(await reading(sign, false));
    const bold = inkBox(await reading(sign, true));
    // Il grassetto finto lo farebbe crescere di qualche punto in ogni direzione.
    expect(Math.abs(bold.h - normal.h)).toBeLessThanOrEqual(1);
    expect(Math.abs(bold.w - normal.w)).toBeLessThanOrEqual(1);
    expect(bold.n).toBeGreaterThan(normal.n * 1.2);
  });

  it('♥ in grassetto è uguale al normale (l’incavo resta)', async () => {
    const normal = inkBox(await reading(HEART, false));
    const bold = inkBox(await reading(HEART, true));
    expect(bold).toEqual(normal);
  });

  it('la variante a peso 700 è registrata e caricata', async () => {
    await reading(DIAMETER_SIGN, true);
    const faces = [...document.fonts].filter((f) => f.family.startsWith('Etichettatrice Diametro'));
    expect(faces.some((f) => f.weight === '700' && f.status === 'loaded')).toBe(true);
    expect(faces.some((f) => f.weight === '400' && f.status === 'loaded')).toBe(true);
  });
});
