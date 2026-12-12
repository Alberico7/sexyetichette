/**
 * Modo leggero per i dispositivi con poca memoria: niente dettatura, editor a 1 pixel per
 * pixel dello schermo, niente ombre e animazioni. «Automatico» lo accende se il browser
 * dichiara 2 GB o meno. Vedi docs/2026-12-12-modo-leggero.md.
 */
import { computed, ref, watch } from 'vue';
import { loadSettings, saveSettings, type LightChoice } from '@/settings';

/** Sotto questa memoria dichiarata (GB) «Automatico» accende il modo leggero. */
export const LIGHT_MEMORY_GB = 2;

export const LIGHT_LABELS: Record<LightChoice, string> = {
  auto: 'Automatico',
  sempre: 'Sempre',
  mai: 'Mai',
};

/** La decisione, senza stato: utile anche ai test. */
export function isLightMode(choice: LightChoice, deviceMemoryGb: number | undefined): boolean {
  if (choice === 'sempre') return true;
  if (choice === 'mai') return false;
  return typeof deviceMemoryGb === 'number' && deviceMemoryGb > 0 && deviceMemoryGb <= LIGHT_MEMORY_GB;
}

/** Memoria dichiarata dal browser (`navigator.deviceMemory`, solo Chromium), o `undefined`. */
export function declaredMemoryGb(): number | undefined {
  const v = (navigator as Navigator & { deviceMemory?: unknown }).deviceMemory;
  return typeof v === 'number' && v > 0 ? v : undefined;
}

/** La scelta salvata; cambia con `setLightChoice`. */
export const lightChoice = ref<LightChoice>(loadSettings().leggero ?? 'auto');

/** Il modo leggero è acceso adesso. */
export const lightMode = computed(() => isLightMode(lightChoice.value, declaredMemoryGb()));

export function setLightChoice(choice: LightChoice): void {
  lightChoice.value = choice;
  saveSettings({ leggero: choice });
}

/** Densità dei disegni dell'editor: 1 nel modo leggero, altrimenti quella dello schermo fino a 2. */
export function editorPixelRatio(): number {
  return lightMode.value ? 1 : Math.min(window.devicePixelRatio || 1, 2);
}

/**
 * `data-leggero` sull'elemento <html> (per gli stili) e, quando il modo leggero si accende,
 * `onLight` (per chiudere la dettatura). Da chiamare una volta all'avvio.
 */
export function applyLightMode(onLight: () => void): void {
  watch(
    lightMode,
    (on) => {
      document.documentElement.toggleAttribute('data-leggero', on);
      if (on) onLight();
    },
    { immediate: true },
  );
}
