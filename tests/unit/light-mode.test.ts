import { describe, expect, it } from 'vitest';
import { isLightMode } from '@/light-mode';
import { parseSettings } from '@/settings';

/** Modo leggero: la decisione e la scelta salvata. Vedi docs/2026-12-12-modo-leggero.md. */
describe('modo leggero', () => {
  it.each([
    [2, true],
    [1, true],
    [0.5, true],
    [0.25, true],
    [4, false],
    [8, false],
    [undefined, false],
  ])('«Automatico» con %s GB dichiarati: acceso = %s', (gb, on) => {
    expect(isLightMode('auto', gb)).toBe(on);
  });

  it('«Sempre» e «Mai» vincono sulla memoria dichiarata', () => {
    for (const gb of [0.5, 2, 8, undefined]) {
      expect(isLightMode('sempre', gb)).toBe(true);
      expect(isLightMode('mai', gb)).toBe(false);
    }
  });

  it('la scelta salvata si legge; un valore non valido si ignora (resta «Automatico»)', () => {
    expect(parseSettings(JSON.stringify({ leggero: 'sempre' })).leggero).toBe('sempre');
    expect(parseSettings(JSON.stringify({ leggero: 'mai', density: 'high' }))).toEqual({
      leggero: 'mai',
      density: 'high',
    });
    expect(parseSettings(JSON.stringify({ leggero: 'forse' })).leggero).toBeUndefined();
    expect(parseSettings(JSON.stringify({ leggero: true })).leggero).toBeUndefined();
  });
});
