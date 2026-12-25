/**
 * Parti estratte da App.vue: rotolo letto e messaggio breve.
 * Vedi docs/2026-11-06-riordino-app-vue.md.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { effectScope, nextTick, type EffectScope } from 'vue';
import { useRollMedia } from '@/composables/roll-media';
import { TOAST_ACTION_MS, TOAST_MS, useToast } from '@/composables/toast';
import type { MediaFormat } from '@/model/types';
import { findMediaById } from '@/printer/media';
import { useDocumentStore } from '@/stores/document';
import { usePrinterStore } from '@/stores/printer';

let scope: EffectScope;

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
  scope = effectScope();
});
afterEach(() => {
  scope.stop();
  vi.useRealTimers();
});

/** Il rotolo letto dalla stampante diventa `media`. */
function readRoll(media: MediaFormat): void {
  usePrinterStore().mediaRead = {
    ok: true,
    detected: { sku: 'S0722520', media, fromCatalog: true },
    fields: [],
    attempts: 1,
  };
}

const small = findMediaById('multi-purpose-small')!;
const address = findMediaById('address-standard')!;

describe('useRollMedia: formato dal rotolo letto', () => {
  it('etichetta vuota: prende il formato del rotolo', async () => {
    const docs = useDocumentStore();
    docs.setMedia(address);
    scope.run(() => useRollMedia());
    readRoll({ ...small, widthMm: 25.4 });
    await nextTick();
    expect(docs.doc.media.id).toBe('multi-purpose-small');
    expect(docs.doc.media.widthMm).toBe(25.4);
  });

  it('etichetta con testi e formato diverso: niente cambia', async () => {
    const docs = useDocumentStore();
    docs.setMedia(address);
    docs.addText('Resta');
    scope.run(() => useRollMedia());
    readRoll({ ...small, widthMm: 25.4 });
    await nextTick();
    expect(docs.doc.media.id).toBe('address-standard');
  });

  it('stesso formato con 25 mm salvati e 25,4 mm dal chip: misura vera, testi agli stessi mm, verso invariato', async () => {
    const docs = useDocumentStore();
    docs.setMedia(small, 'across');
    const el = docs.addText('Misura');
    const before = { x: el.x, y: el.y, width: el.width, height: el.height };
    scope.run(() => useRollMedia());
    readRoll({ ...small, widthMm: 25.4 });
    await nextTick();
    expect(docs.doc.media.widthMm).toBe(25.4);
    expect(docs.doc.direction).toBe('across');
    const after = docs.doc.elements[0]!;
    expect({ x: after.x, y: after.y, width: after.width, height: after.height }).toEqual(before);
  });
});

describe('«Annulla» dopo «Elimina»', () => {
  it('l’etichetta vuota ha preso il formato del rotolo: tornano testo, formato e verso di prima', async () => {
    const docs = useDocumentStore();
    docs.setMedia(address, 'across');
    const el = docs.addText('Torna');
    const before = { media: docs.doc.media, direction: docs.doc.direction };
    scope.run(() => useRollMedia());
    docs.removeElement(el.id);
    readRoll(small);
    await nextTick();
    expect(docs.doc.media.id).toBe('multi-purpose-small');
    docs.restoreElement(el, 0, before);
    expect(docs.doc.media.id).toBe('address-standard');
    expect(docs.doc.direction).toBe('across');
    expect(docs.doc.elements.map((e) => e.id)).toEqual([el.id]);
    expect(docs.selectedId).toBe(el.id);
    // Due volte non lo raddoppia.
    docs.restoreElement(el, 0, before);
    expect(docs.doc.elements).toHaveLength(1);
  });
});

describe('useToast: messaggio breve', () => {
  it('con un pulsante dura 5 s; il tocco esegue l’azione una volta sola e toglie il messaggio', () => {
    vi.useFakeTimers();
    const t = useToast();
    const run = vi.fn();
    t.show('Eliminato', { label: 'Annulla', run });
    vi.advanceTimersByTime(TOAST_ACTION_MS - 100);
    expect(t.action.value?.label).toBe('Annulla');
    t.runAction();
    t.runAction();
    expect(run).toHaveBeenCalledTimes(1);
    expect(t.text.value).toBeNull();
    // Scaduto o tolto: l’azione non resta in memoria.
    t.show('Eliminato', { label: 'Annulla', run });
    vi.advanceTimersByTime(TOAST_ACTION_MS + 100);
    expect(t.action.value).toBeNull();
    t.show('Eliminato', { label: 'Annulla', run });
    t.show(null);
    expect(t.action.value).toBeNull();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('un messaggio semplice non toglie «Annulla»: compare dopo', () => {
    vi.useFakeTimers();
    const t = useToast();
    const run = vi.fn();
    t.show('Eliminato', { label: 'Annulla', run });
    t.show('Stampata ✓');
    expect(t.text.value).toBe('Eliminato');
    vi.advanceTimersByTime(TOAST_ACTION_MS + 100);
    expect(t.text.value).toBe('Stampata ✓');
    expect(t.action.value).toBeNull();
    vi.advanceTimersByTime(TOAST_MS + 100);
    expect(t.text.value).toBeNull();
    // Toccando «Annulla» il messaggio in attesa compare subito; `null` toglie anche quello.
    t.show('Eliminato', { label: 'Annulla', run });
    t.show('Stampata ✓');
    t.runAction();
    expect(run).toHaveBeenCalledTimes(1);
    expect(t.text.value).toBe('Stampata ✓');
    t.show('Eliminato', { label: 'Annulla', run });
    t.show('Stampata ✓');
    t.show(null);
    vi.advanceTimersByTime(TOAST_ACTION_MS * 2);
    expect(t.text.value).toBeNull();
  });

  it('compare, sparisce dopo 3 s; un messaggio nuovo sostituisce il precedente', () => {
    vi.useFakeTimers();
    const t = useToast();
    t.show('Stampata ✓');
    expect(t.text.value).toBe('Stampata ✓');
    vi.advanceTimersByTime(TOAST_MS - 100);
    t.show('Stampate 2 copie ✓');
    vi.advanceTimersByTime(TOAST_MS - 100);
    // Il primo timer non cancella il secondo messaggio.
    expect(t.text.value).toBe('Stampate 2 copie ✓');
    vi.advanceTimersByTime(200);
    expect(t.text.value).toBeNull();
  });

  it('show(null) lo toglie subito', () => {
    const t = useToast();
    t.show('Stampata ✓');
    t.show(null);
    expect(t.text.value).toBeNull();
  });
});
