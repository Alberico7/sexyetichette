/** Quando un pannello trascinato si chiude (docs/2026-12-25-interfaccia-morbida.md). */
import { describe, expect, it } from 'vitest';
import { shouldClose } from '@/composables/drag-dismiss';

describe('trascinamento di un pannello alto 400', () => {
  it.each([
    ['corto e lento: torna su', 60, 0.1, false],
    ['oltre un quarto, anche fermo: si chiude', 101, 0, true],
    ['colpo veloce: si chiude', 40, 0.9, true],
    ['colpo veloce ma cortissimo (tocco mosso): torna su', 10, 2, false],
    ['verso l’alto: torna su', -200, -2, false],
  ])('%s', (_, distance, speed, closes) => {
    expect(shouldClose(distance, 400, speed)).toBe(closes);
  });
});
