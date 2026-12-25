/**
 * Trascinamento verso il basso per chiudere un pannello.
 *
 * Gli eventi si agganciano nel template alla maniglia o al titolo (`v-on="drag.on"`): spariscono
 * con il pannello, senza ascoltatori globali. Lo spostamento va nella variabile CSS `--drag` del
 * pannello, così la chiusura animata riparte da dove il dito lo ha lasciato.
 * Vedi docs/2026-12-25-interfaccia-morbida.md.
 */
import { ref, watch, type Ref } from 'vue';

/** Parte dell'altezza del pannello oltre la quale, lasciandolo, si chiude. */
export const CLOSE_FRACTION = 0.25;
/** Colpo veloce verso il basso: velocità (px/ms) e spostamento minimo (px). */
export const FLICK_SPEED = 0.5;
export const FLICK_MIN = 24;
/** La velocità si misura sugli ultimi millisecondi: un dito fermo prima di lasciare non è un colpo. */
const SPEED_WINDOW_MS = 100;

/** La decisione, senza stato: utile anche ai test. */
export function shouldClose(distance: number, height: number, speed: number): boolean {
  if (distance <= 0) return false;
  return distance > height * CLOSE_FRACTION || (speed > FLICK_SPEED && distance > FLICK_MIN);
}

export function useDragDismiss(panel: Ref<HTMLElement | null>, close: () => void) {
  const dragging = ref(false);
  let pointer: number | null = null;
  let startY = 0;
  let samples: { t: number; y: number }[] = [];

  function moveTo(distance: number): void {
    panel.value?.style.setProperty('--drag', `${distance}px`);
  }

  function reset(): void {
    pointer = null;
    samples = [];
    dragging.value = false;
  }

  // Pannello chiuso per un altro motivo mentre il dito lo tiene (fine della stampa, «indietro»):
  // la fine del gesto non arriva più, quindi si riparte da capo.
  watch(panel, reset);

  function pointerdown(e: PointerEvent): void {
    // Un dito solo; la ✕ nel titolo resta un pulsante normale.
    if (pointer !== null || e.button !== 0 || (e.target as Element).closest('button')) return;
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      return; // puntatore già rilasciato
    }
    pointer = e.pointerId;
    startY = e.clientY;
    samples = [{ t: e.timeStamp, y: e.clientY }];
    dragging.value = true;
  }

  function pointermove(e: PointerEvent): void {
    if (e.pointerId !== pointer) return;
    samples = [...samples.filter((s) => e.timeStamp - s.t <= SPEED_WINDOW_MS), { t: e.timeStamp, y: e.clientY }];
    moveTo(Math.max(0, e.clientY - startY));
  }

  function pointerup(e: PointerEvent): void {
    if (e.pointerId !== pointer) return;
    const recent = samples.filter((s) => e.timeStamp - s.t <= SPEED_WINDOW_MS);
    const first = recent[0];
    const speed = first && e.timeStamp > first.t ? (e.clientY - first.y) / (e.timeStamp - first.t) : 0;
    const closing = shouldClose(e.clientY - startY, panel.value?.offsetHeight ?? Infinity, speed);
    reset();
    if (closing) close();
    else moveTo(0);
  }

  /** Gesto interrotto (chiamata in arrivo, gesto di sistema): il pannello torna al suo posto. */
  function cancel(e: PointerEvent): void {
    if (e.pointerId !== pointer) return;
    reset();
    moveTo(0);
  }

  /**
   * Vuoto apposta. Il browser sposta il tocco di un dito sull'elemento «toccabile» più vicino: senza
   * un ascoltatore di click la maniglia non conta, e il tocco andava alla casella del testo lì sotto.
   */
  function click(): void {}

  return {
    dragging,
    on: { pointerdown, pointermove, pointerup, pointercancel: cancel, lostpointercapture: cancel, click },
  };
}
