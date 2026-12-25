<script setup lang="ts">
/**
 * Riga con un interruttore a destra. È un pulsante con `aria-pressed`: tutta la riga si tocca.
 * `data-testid` e `@click` passano al pulsante. Vedi docs/2026-12-25-interfaccia-morbida.md.
 */
defineProps<{
  on: boolean;
  /** Riga di aiuto sotto la scritta. */
  hint?: string;
}>();
</script>

<template>
  <button type="button" class="toggle" :aria-pressed="on">
    <span class="label">
      <slot />
      <small v-if="hint">{{ hint }}</small>
    </span>
    <span class="switch" aria-hidden="true" />
  </button>
</template>

<style scoped>
.toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  padding: 8px 14px;
  text-align: left;
}

.label {
  display: grid;
  min-width: 0;
}

.switch {
  position: relative;
  flex: none;
  width: 52px;
  height: 32px;
  border-radius: 16px;
  /* Spento: contorno ben visibile sul fondo dei pulsanti (almeno 3:1). */
  background: var(--switch-off);
  transition: background-color 200ms;
}

.switch::after {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: var(--surface);
  transition: transform 200ms var(--ease);
}

.toggle[aria-pressed='true'] .switch {
  background: var(--accent);
}

.toggle[aria-pressed='true'] .switch::after {
  background: var(--accent-text);
  transform: translateX(20px);
}
</style>
