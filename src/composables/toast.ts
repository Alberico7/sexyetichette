/**
 * Messaggio breve in basso (per esempio «Stampata ✓»), che sparisce da solo.
 * Può avere un pulsante, come «Annulla» dopo «Elimina» (docs/2026-12-25-interfaccia-morbida.md).
 */
import { ref, shallowRef, type Ref } from 'vue';

/** Durata del messaggio. */
export const TOAST_MS = 3000;
/** Durata di un messaggio con un pulsante: c'è il tempo di toccarlo. */
export const TOAST_ACTION_MS = 5000;

export interface ToastAction {
  label: string;
  run(): void;
}

export interface Toast {
  text: Ref<string | null>;
  action: Ref<ToastAction | null>;
  /**
   * Mostra un messaggio (sostituisce il precedente); `null` lo toglie subito.
   * Un messaggio semplice non toglie «Annulla»: aspetta il suo turno.
   */
  show(text: string | null, action?: ToastAction): void;
  /** Tocco sul pulsante: toglie il messaggio ed esegue l'azione, una volta sola. */
  runAction(): void;
}

export function useToast(ms = TOAST_MS): Toast {
  const text = ref<string | null>(null);
  const action = shallowRef<ToastAction | null>(null);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let waiting: string | null = null;
  function show(next: string | null, nextAction?: ToastAction): void {
    if (next && !nextAction && action.value) {
      waiting = next;
      return;
    }
    if (timer) clearTimeout(timer);
    timer = null;
    waiting = null;
    text.value = next;
    // Con il messaggio se ne va anche l'azione, e quello che tiene in memoria.
    action.value = next && nextAction ? nextAction : null;
    if (next) timer = setTimeout(finish, nextAction ? TOAST_ACTION_MS : ms);
  }
  /** Messaggio finito: tocca a quello in attesa, se c'è. */
  function finish(): void {
    const next = waiting;
    show(null);
    if (next) show(next);
  }
  function runAction(): void {
    const current = action.value;
    finish();
    current?.run();
  }
  return { text, action, show, runAction };
}
