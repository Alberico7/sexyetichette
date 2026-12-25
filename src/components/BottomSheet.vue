<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue';
import UiIcon from './UiIcon.vue';

const props = defineProps<{ open: boolean; title: string }>();
const emit = defineEmits<{ close: [] }>();

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Escape') emit('close');
}

watch(
  () => props.open,
  (open) => {
    if (open) window.addEventListener('keydown', onKey);
    else window.removeEventListener('keydown', onKey);
  },
  { immediate: true },
);
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="backdrop" @click.self="emit('close')">
      <section class="sheet" role="dialog" aria-modal="true" :aria-label="title">
        <header class="sheet-header">
          <h2>{{ title }}</h2>
          <button class="close" type="button" aria-label="Chiudi" @click="emit('close')">
            <UiIcon name="close" />
          </button>
        </header>
        <div class="sheet-body">
          <slot />
        </div>
        <footer v-if="$slots.footer" class="sheet-footer">
          <slot name="footer" />
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 50;
  background: rgb(20 18 15 / 0.3);
  display: flex;
  align-items: flex-end;
  justify-content: center;
}

.sheet {
  width: 100%;
  max-width: 560px;
  max-height: 88dvh;
  display: flex;
  flex-direction: column;
  background: var(--bg);
  border-radius: var(--radius-panel) var(--radius-panel) 0 0;
  box-shadow: 0 -8px 24px rgb(0 0 0 / 0.15);
  padding-bottom: var(--safe-bottom);
}

.sheet-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 10px 2px 20px;
}

.sheet-header h2 {
  flex: 1;
  margin: 0;
  font-size: 1.3rem;
  letter-spacing: -0.01em;
}

/* Si tocca su 48 px; il cerchio che si vede è di 36. */
.close {
  position: relative;
  display: grid;
  place-items: center;
  width: var(--tap);
  padding: 0;
  background: transparent;
}

.close::before {
  content: '';
  position: absolute;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--fill);
}

.close .ui-icon {
  position: relative;
  width: 20px;
  height: 20px;
}

.sheet-body {
  /* Le schede della Diagnostica restano in alto coprendo anche questo spazio. */
  --sheet-top: 10px;
  overflow-y: auto;
  overflow-x: hidden;
  padding: var(--sheet-top) 16px 16px;
  display: grid;
  /* Ogni riga alta quanto il suo contenuto: su schermi bassi si scorre invece di
     schiacciare (l'anteprima veniva tagliata su un Realme GT Master Edition con Brave). */
  grid-auto-rows: max-content;
  gap: 14px;
}

.sheet-footer {
  padding: 12px 16px;
  border-top: 1px solid var(--border);
  display: flex;
  gap: 8px;
}
/* Orizzontale su telefono: tutta l'altezza, intestazione bassa, più largo (docs/2026-11-08-orizzontale.md). */
@media (max-height: 600px) {
  :root[data-screen='landscape'] .sheet {
    max-width: 720px;
    max-height: calc(100dvh - 6px);
    border-radius: 14px 14px 0 0;
  }

  :root[data-screen='landscape'] .sheet-header {
    padding: 2px 4px 2px 16px;
  }

  :root[data-screen='landscape'] .sheet-header h2 {
    font-size: 1rem;
  }

  :root[data-screen='landscape'] .close {
    min-height: 44px;
    width: 44px;
  }

  :root[data-screen='landscape'] .sheet-body {
    padding: 10px 16px;
    gap: 10px;
  }

  :root[data-screen='landscape'] .sheet-footer {
    padding: 8px 16px;
  }
}
/* Orizzontale con la tastiera aperta: intestazione minima, per lasciare spazio alla ricerca (docs/2026-11-08-orizzontale-tastiera.md). */
@media (max-height: 260px) {
  :root[data-screen='landscape'] .sheet {
    max-height: 100dvh;
    border-radius: 0;
  }

  :root[data-screen='landscape'] .sheet-header {
    padding: 0 4px 0 16px;
  }

  :root[data-screen='landscape'] .close {
    min-height: 36px;
    width: 40px;
  }

  :root[data-screen='landscape'] .sheet-body {
    --sheet-top: 4px;
    padding: 4px 16px;
  }
}

/* Modo leggero: niente ombre (docs/2026-12-12-modo-leggero.md). */
:root[data-leggero] .sheet {
  box-shadow: none;
}
</style>
