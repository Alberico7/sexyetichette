<script setup lang="ts">
/**
 * Pannello agganciato in basso per il testo o il codice a barre selezionato:
 * l'etichetta resta visibile sopra mentre si scrive.
 */
import BarcodeProperties from '@/components/BarcodeProperties.vue';
import { ref } from 'vue';
import PrintButtons from '@/components/PrintButtons.vue';
import TextProperties from '@/components/TextProperties.vue';
import { useDragDismiss } from '@/composables/drag-dismiss';
import type { LabelElement } from '@/model/types';

defineProps<{
  element: LabelElement;
  /** Aperto da «+ Testo»: la tastiera compare subito. */
  autofocus: boolean;
  printing: boolean;
}>();
const emit = defineEmits<{ remove: []; done: []; print: []; copies: [] }>();

// Trascinato giù dalla maniglia: come «Fine».
const dock = ref<HTMLElement | null>(null);
const { dragging, on: dragOn } = useDragDismiss(dock, () => emit('done'));
</script>

<template>
  <section
    ref="dock"
    class="dock"
    :class="{ dragging }"
    :aria-label="element.type === 'text' ? 'Testo' : 'Codice a barre'"
    :data-testid="element.type === 'text' ? 'text-panel' : 'barcode-panel'"
  >
    <div class="handle" aria-hidden="true" data-testid="dock-handle" v-on="dragOn" />
    <div class="dock-body">
      <TextProperties v-if="element.type === 'text'" :key="element.id" :element="element" :autofocus="autofocus" />
      <BarcodeProperties v-else :key="element.id" :element="element" :autofocus="autofocus" />
    </div>
    <div class="dock-actions">
      <button
        type="button"
        class="danger"
        :aria-label="element.type === 'text' ? 'Elimina il testo' : 'Elimina il codice'"
        @click="emit('remove')"
      >
        Elimina
      </button>
      <button type="button" data-testid="text-done" @click="emit('done')">Fine</button>
      <PrintButtons testid="text" :printing="printing" @print="emit('print')" @copies="emit('copies')" />
    </div>
  </section>
</template>

<style scoped>
.dock {
  position: relative;
  transform: translateY(var(--drag, 0));
  transition: transform var(--panel-out) var(--ease);
  flex: 0 1 auto;
  max-height: 58dvh;
  display: flex;
  flex-direction: column;
  background: var(--surface);
  border-radius: var(--radius-panel) var(--radius-panel) 0 0;
  box-shadow: 0 -4px 16px rgb(0 0 0 / 0.1);
}

/* Solo mentre il dito lo tiene: in uscita la classe resta, ma il pannello deve scendere. */
.dock.dragging:not(.dock-leave-active) {
  transition: none;
}

/*
 * Maniglia nella fascia sottile sopra la casella: l'area sensibile continua per 12 px sopra il
 * bordo del pannello, solo al centro, per non coprire i cerchietti dell'editor.
 */
.handle {
  position: absolute;
  top: -12px;
  left: 50%;
  z-index: 1;
  width: 160px;
  height: 24px;
  margin-left: -80px;
  touch-action: none;
}

.handle::before {
  content: '';
  position: absolute;
  top: 16px;
  left: 50%;
  width: 38px;
  height: 4px;
  margin-left: -19px;
  border-radius: 2px;
  background: var(--border);
}

.dock-body {
  overflow-y: auto;
  overflow-x: hidden;
  /* Il contenuto che scorre si ferma sotto la maniglia. */
  margin-top: 10px;
  padding: 2px 12px 4px;
  display: grid;
  /* Righe alte quanto il contenuto: con poco spazio si scorre, le scritte non escono dai riquadri. */
  grid-auto-rows: max-content;
  gap: 12px;
}

.dock-actions {
  display: grid;
  grid-template-columns: 1fr 1fr 1.9fr;
  gap: 6px;
  padding: 8px 8px calc(8px + var(--safe-bottom));
}

.dock-actions :deep(button) {
  padding: 0 4px;
  min-height: 52px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* Orizzontale su telefono: colonna a destra, etichetta visibile a sinistra (docs/2026-11-08-orizzontale.md). */
@media (max-height: 600px) {
  :root[data-screen='landscape'] .dock {
    flex: none;
    width: min(460px, 52vw);
    max-height: none;
    border-radius: var(--radius-panel) 0 0 0;
    box-shadow: -4px 0 16px rgb(0 0 0 / 0.1);
  }

  /* A destra non c'è niente da trascinare giù. */
  :root[data-screen='landscape'] .handle {
    display: none;
  }

  :root[data-screen='landscape'] .dock-body {
    flex: 1 1 auto;
    min-height: 0;
    margin-top: 0;
    padding: 8px 8px 4px;
    gap: 8px;
  }

  :root[data-screen='landscape'] .dock-actions :deep(button) {
    min-height: 48px;
  }
}
/*
 * Orizzontale con la tastiera aperta: solo la casella del testo, per vedere cosa si scrive.
 * Fine e Stampa tornano chiudendo la tastiera (docs/2026-11-08-orizzontale-tastiera.md).
 */
@media (max-height: 260px) {
  :root[data-screen='landscape'] .dock-body {
    display: flex;
    flex-direction: column;
    padding: 6px;
  }

  :root[data-screen='landscape'] .dock-actions {
    display: none;
  }
}

/* Modo leggero: niente ombre (docs/2026-12-12-modo-leggero.md). */
:root[data-leggero] .dock {
  box-shadow: none;
}
</style>
