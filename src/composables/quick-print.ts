/**
 * Stampa rapida: un tocco su «Stampa» manda subito il lavoro, senza il pannello
 * dell'anteprima. Se c'è qualcosa da guardare prima (stampante non pronta,
 * etichetta vuota, testo che non entra, formato diverso dal rotolo) non stampa
 * e chiede di aprire l'anteprima, che mostra l'avviso.
 * Vedi docs/2026-11-06-stampa-rapida.md.
 */
import { computed, ref } from 'vue';
import { plainCopy } from '@/model/document';
import type { LabelDocument } from '@/model/types';
import { sameMediaSize } from '@/printer/media';
import { clampCopies } from '@/printer/print-flow';
import { countBlack } from '@/printer/raster';
import type { PreparedLabel } from '@/render/export';
import { resolveFontSize, barcodeStatus } from '@/render/scene';
import { useDocumentStore } from '@/stores/document';
import { usePreviewStore } from '@/stores/preview';
import { usePrinterStore } from '@/stores/printer';
import { useRecentStore } from '@/stores/recent';

export type QuickPrintResult = 'printed' | 'preview' | 'failed' | 'busy';

/** Condiviso fra tutti i pulsanti: un doppio tocco non stampa due volte. */
const busy = ref(false);

/** Avvisi che l'anteprima mostra e che fermano la stampa rapida. */
export function usePrintWarnings() {
  const store = useDocumentStore();
  const printer = usePrinterStore();
  const mismatch = computed(() => !!printer.detected && !sameMediaSize(printer.detected.media, store.doc.media));
  const overflow = computed(() =>
    store.doc.elements.some((el) => el.type === 'text' && el.autoFit && resolveFontSize(el).overflow),
  );
  /** Primo codice a barre con un problema: blocca la stampa (docs/2026-11-24-codici-a-barre.md). */
  const barcodeError = computed(() => {
    for (const el of store.doc.elements) {
      if (el.type !== 'barcode') continue;
      const { error } = barcodeStatus(el);
      if (error) return error;
    }
    return null;
  });
  return { mismatch, overflow, barcodeError };
}

/** Stampa e, se riesce, mette l'etichetta fra le recenti con il bitmap appena stampato. */
export function usePrintAndRemember() {
  const printer = usePrinterStore();
  const recent = useRecentStore();
  return async (doc: LabelDocument, prepare: () => Promise<PreparedLabel>, copies?: number): Promise<boolean> => {
    let printed: PreparedLabel | null = null;
    const ok = await printer.print(doc, async () => (printed = await prepare()), copies);
    if (ok) recent.add(doc, printed);
    return ok;
  };
}

export function useQuickPrint() {
  const store = useDocumentStore();
  const printer = usePrinterStore();
  const preview = usePreviewStore();
  const printAndRemember = usePrintAndRemember();
  const { mismatch, overflow, barcodeError } = usePrintWarnings();
  const printing = computed(() => busy.value || printer.state === 'printing');

  async function print(copies = 1): Promise<QuickPrintResult> {
    if (printing.value) return 'busy';
    busy.value = true;
    try {
      if (
        printer.state !== 'connected' ||
        printer.blockingProblems.length > 0 ||
        mismatch.value ||
        overflow.value ||
        barcodeError.value
      ) {
        return 'preview';
      }
      const snapshot = plainCopy(store.doc);
      let prepared: PreparedLabel;
      try {
        prepared = await preview.ensure();
      } catch {
        return 'preview';
      }
      if (countBlack(prepared.wireBitmap) === 0) return 'preview';
      // Copie passate direttamente: le copie del pannello di stampa non cambiano.
      const ok = await printAndRemember(snapshot, async () => prepared, clampCopies(copies));
      return ok ? 'printed' : 'failed';
    } finally {
      busy.value = false;
    }
  }

  return { print, printing };
}
