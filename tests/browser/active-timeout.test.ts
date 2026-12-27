/** Tempo massimo che non scatta per colpa di una sospensione (docs/2026-12-27-manutenibilita.md). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startActiveTimeout } from '@/voice/active-timeout';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('tempo massimo con la pagina attiva', () => {
  it('scade una volta sola; annullato, non scade', () => {
    const expired = vi.fn();
    startActiveTimeout(30_000, expired);
    startActiveTimeout(30_000, expired)();
    vi.advanceTimersByTime(29_999);
    expect(expired).not.toHaveBeenCalled();
    vi.advanceTimersByTime(120_000);
    expect(expired).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('dopo una sospensione della pagina il conto riparte', () => {
    const expired = vi.fn();
    startActiveTimeout(30_000, expired);
    // Il telefono ha dormito 10 minuti: l'orologio è avanti, il timer scatta solo ora.
    vi.setSystemTime(Date.now() + 600_000);
    vi.advanceTimersByTime(30_000);
    expect(expired).not.toHaveBeenCalled();
    vi.advanceTimersByTime(30_000);
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it('con la pagina nascosta aspetta', () => {
    const expired = vi.fn();
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    startActiveTimeout(30_000, expired);
    vi.advanceTimersByTime(300_000);
    expect(expired).not.toHaveBeenCalled();
    hidden.mockReturnValue(false);
    vi.advanceTimersByTime(30_000);
    expect(expired).toHaveBeenCalledTimes(1);
  });
});
