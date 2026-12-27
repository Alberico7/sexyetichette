<script setup lang="ts">
/**
 * Scheda «Dispositivo» della Diagnostica: il modo leggero per i dispositivi con poca memoria.
 * Vedi docs/2026-12-12-modo-leggero.md.
 */
import { computed } from 'vue';
import { decimal } from '@/format';
import type { LightChoice } from '@/settings';
import { LIGHT_LABELS, LIGHT_MEMORY_GB, declaredMemoryGb, lightChoice, lightMode, setLightChoice } from '@/light-mode';

const CHOICES = Object.keys(LIGHT_LABELS) as LightChoice[];

const memory = declaredMemoryGb();
const gb = (n: number) => `${decimal(n)} GB`;

const status = computed(() => {
  const state = lightMode.value ? 'Acceso' : 'Spento';
  const declared =
    memory === undefined ? 'il browser non dichiara la memoria' : `il browser dichiara ${gb(memory)} di memoria`;
  return `${state}: ${declared}.`;
});
</script>

<template>
  <section class="device" data-testid="device-settings">
    <div class="field">
      Modo leggero
      <div class="segmented" role="group" aria-label="Modo leggero">
        <button
          v-for="c in CHOICES"
          :key="c"
          type="button"
          :aria-pressed="lightChoice === c"
          :data-testid="`light-${c}`"
          @click="setLightChoice(c)"
        >
          {{ LIGHT_LABELS[c] }}
        </button>
      </div>
    </div>
    <p class="status" :class="{ on: lightMode }" role="status" data-testid="light-status">{{ status }}</p>
    <p class="muted">
      Per i dispositivi con poca memoria. «Automatico» lo accende se il browser dichiara {{ gb(LIGHT_MEMORY_GB) }} o
      meno.
    </p>
    <ul class="muted">
      <li>Niente dettatura: il microfono non compare e il modello (circa 530 MB in memoria) si chiude.</li>
      <li>Editor disegnato a densità normale: un po' meno nitido, ma l'anteprima e la stampa non cambiano.</li>
      <li>Niente ombre e animazioni.</li>
    </ul>
  </section>
</template>

<style scoped>
.device {
  display: grid;
  gap: 10px;
  padding-top: 14px;
}

.field {
  display: grid;
  gap: 6px;
  font-weight: 600;
}

.status {
  margin: 0;
  font-weight: 600;
}

.status.on {
  color: var(--ok);
}

.muted {
  margin: 0;
  color: var(--muted);
  font-size: 0.92rem;
}

ul.muted {
  padding-left: 1.2em;
  display: grid;
  gap: 4px;
}
</style>
