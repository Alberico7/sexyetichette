<script setup lang="ts">
/**
 * Barra in basso dell'editor: «＋ Testo», poi il codice a barre e «Recenti» (icone) oppure,
 * con un elemento selezionato, «Modifica · Elimina»; l'occhio (anteprima) e «Stampa ×1».
 * Con un elemento selezionato il pulsante del codice non c'è: non ci sarebbe spazio per le scritte.
 * Il pulsante del codice a barre: docs/2026-11-24-codici-a-barre.md (scelta c dell'utente).
 */
import PrintButtons from '@/components/PrintButtons.vue';
import UiIcon from '@/components/UiIcon.vue';

defineProps<{
  /** C'è un elemento selezionato: mostra Modifica ed Elimina al posto di Recenti. */
  selected: boolean;
  /** C'è un elemento modificabile selezionato (Modifica attivo). */
  canEdit: boolean;
  printing: boolean;
}>();
const emit = defineEmits<{
  addText: [];
  addBarcode: [];
  recent: [];
  edit: [];
  remove: [];
  preview: [];
  print: [];
  copies: [];
}>();
</script>

<template>
  <nav class="actions" :class="{ three: !selected }" aria-label="Azioni">
    <button type="button" data-testid="add-text" @click="emit('addText')">＋ Testo</button>
    <button
      v-if="!selected"
      type="button"
      class="icon-btn"
      data-testid="add-barcode"
      aria-label="Aggiungi un codice a barre"
      title="Codice a barre"
      @click="emit('addBarcode')"
    >
      <svg viewBox="0 0 28 22" width="28" height="22" aria-hidden="true">
        <path
          d="M2 2v14M5 2v14M7 2v14M11 2v14M13 2v14M16 2v14M20 2v14M22 2v14M26 2v14"
          stroke="currentColor"
          stroke-width="1.6"
        />
        <path d="M5 2v14M16 2v14M22 2v14" stroke="currentColor" stroke-width="2.6" />
        <path d="M2 20h24" stroke="currentColor" stroke-width="1.4" stroke-dasharray="2 2" />
      </svg>
    </button>
    <button
      v-if="!selected"
      type="button"
      class="icon-btn"
      data-testid="open-recent"
      aria-label="Recenti"
      title="Recenti"
      @click="emit('recent')"
    >
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
        <path
          d="M4 12a8 8 0 1 0 2.5-5.8M4 4v4.5h4.5M12 7.5V12l3 2"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </button>
    <template v-else>
      <button type="button" :disabled="!canEdit" data-testid="edit-selected" @click="emit('edit')">Modifica</button>
      <button type="button" class="danger" @click="emit('remove')">Elimina</button>
    </template>
    <button
      type="button"
      class="icon-btn"
      data-testid="open-preview"
      aria-label="Anteprima"
      title="Anteprima"
      @click="emit('preview')"
    >
      <UiIcon name="eye" />
    </button>
    <PrintButtons testid="open" :printing="printing" @print="emit('print')" @copies="emit('copies')" />
  </nav>
</template>

<style scoped>
.actions {
  display: grid;
  /* ＋ Testo · Modifica · Elimina · anteprima · Stampa (con un elemento selezionato) */
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr) minmax(0, 0.94fr) 44px minmax(0, 1.68fr);
  gap: 4px;
  /* Staccata dai bordi. */
  margin: 0 6px calc(8px + var(--safe-bottom));
  padding: 6px;
  border-radius: var(--radius-panel);
  background: var(--surface);
  box-shadow: 0 4px 18px rgb(0 0 0 / 0.12);
}

/* Niente selezionato: ＋ Testo · codice · Recenti · anteprima · Stampa */
.actions.three {
  grid-template-columns: minmax(0, 1fr) 52px 52px 52px minmax(0, 1.6fr);
}

.icon-btn {
  display: grid;
  place-items: center;
}

.actions:not(.three) :deep(button) {
  font-size: 0.95rem;
}

.actions :deep(button) {
  padding: 0 2px;
  min-height: 52px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.actions > button {
  border-radius: 20px;
}

.actions :deep(.main) {
  border-start-start-radius: 20px;
  border-end-start-radius: 20px;
}

.actions :deep(.copies) {
  border-start-end-radius: 20px;
  border-end-end-radius: 20px;
}

.actions :deep(.stop) {
  border-radius: 20px;
}

/* Telefoni stretti (360 punti): scritte più piccole, ma intere. */
@media (max-width: 380px) {
  .actions {
    gap: 3px;
    margin-inline: 4px;
  }

  .actions :deep(button) {
    padding: 0;
    font-size: 0.8rem;
  }

  .actions.three {
    grid-template-columns: minmax(0, 1fr) 48px 48px 48px minmax(0, 1.6fr);
  }

  .actions.three :deep(button) {
    font-size: 0.9rem;
  }
}

/* Orizzontale su telefono: attaccata ai bordi, lo spazio serve all'etichetta. */
@media (max-height: 600px) {
  :root[data-screen='landscape'] .actions {
    margin: 0;
    padding-bottom: calc(6px + var(--safe-bottom));
    border-radius: 0;
    box-shadow: none;
  }
}

/* Modo leggero: niente ombre (docs/2026-12-12-modo-leggero.md). */
:root[data-leggero] .actions {
  box-shadow: none;
}
</style>
