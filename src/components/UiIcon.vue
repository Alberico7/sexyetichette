<script setup lang="ts">
/**
 * Icone a linea, a una sola tinta: prendono il colore del testo del pulsante (currentColor),
 * come «Recenti» e come le icone del Compilatore misure. Disegni fatti qui.
 * Vedi docs/2026-12-05-icone-monocromatiche.md.
 */
export type UiIconName =
  'eye' | 'wrench' | 'theme-auto' | 'sun' | 'moon' | 'close' | 'check' | 'minus' | 'plus' | 'chevron';

defineProps<{ name: UiIconName }>();
</script>

<template>
  <svg
    class="ui-icon"
    :data-icon="name"
    viewBox="0 0 24 24"
    width="24"
    height="24"
    aria-hidden="true"
    focusable="false"
  >
    <template v-if="name === 'eye'">
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </template>
    <path
      v-else-if="name === 'wrench'"
      d="M19.07 7.47L16.48 10.07L13.93 7.52L16.53 4.93A5 5 0 0 0 10.02 11.72L5.24 16.5A1.6 1.6 0 0 0 7.5 18.76L12.28 13.98A5 5 0 0 0 19.07 7.47Z"
    />
    <template v-else-if="name === 'theme-auto'">
      <circle cx="12" cy="12" r="8.5" />
      <path class="filled" d="M12 3.5a8.5 8.5 0 0 0 0 17z" />
    </template>
    <template v-else-if="name === 'sun'">
      <circle cx="12" cy="12" r="4" />
      <path
        d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"
      />
    </template>
    <path v-else-if="name === 'moon'" d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z" />
    <path v-else-if="name === 'close'" d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
    <path v-else-if="name === 'check'" d="M5 12.5l4.5 4.5L19 7.5" />
    <path v-else-if="name === 'minus'" d="M6 12h12" />
    <path v-else-if="name === 'plus'" d="M6 12h12M12 6v12" />
    <path v-else-if="name === 'chevron'" d="M7 10l5 5 5-5" />
  </svg>
</template>

<style scoped>
.ui-icon {
  display: block;
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.ui-icon .filled {
  fill: currentColor;
}
</style>
