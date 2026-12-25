/**
 * Movimenti dell'interfaccia: spenti con «riduci movimento» del telefono e nel modo leggero.
 * Le transizioni solo CSS le spegne base.css; qui c'è quello che serve ai componenti.
 * Vedi docs/2026-12-25-interfaccia-morbida.md.
 */
import { computed, ref } from 'vue';
import { lightMode } from '@/light-mode';

/** Durate (ms) dei pannelli: le stesse in base.css (--panel-in, --panel-out). */
export const PANEL_MS = { enter: 320, leave: 220 };

const media =
  typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
const reduced = ref(media?.matches ?? false);
// Un ascoltatore solo, per tutta la vita della pagina.
media?.addEventListener('change', (e) => (reduced.value = e.matches));

/** Prima che un pannello esca: la tastiera si chiude subito, non a movimento finito. */
export function blurInside(panel: Element): void {
  const active = document.activeElement;
  if (active instanceof HTMLElement && panel.contains(active)) active.blur();
}

export const motionOn = computed(() => !reduced.value && !lightMode.value);
