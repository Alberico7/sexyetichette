<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import { useDragDismiss } from '@/composables/drag-dismiss';
import { PANEL_MS, blurInside, motionOn } from '@/motion';
import UiIcon from './UiIcon.vue';

const props = defineProps<{ open: boolean; title: string }>();
const emit = defineEmits<{ close: [] }>();

const sheet = ref<HTMLElement | null>(null);
const { dragging, on: dragOn } = useDragDismiss(sheet, () => emit('close'));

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
    <!-- Durata esplicita: il pannello si toglie anche se il browser non segnala la fine dell'animazione. -->
    <Transition name="panel" :css="motionOn" :duration="PANEL_MS" @before-leave="blurInside">
      <div v-if="open" class="backdrop" @click.self="emit('close')">
        <section ref="sheet" class="sheet" :class="{ dragging }" role="dialog" aria-modal="true" :aria-label="title">
          <header class="sheet-header" data-testid="sheet-handle" v-on="dragOn">
            <span class="grabber" aria-hidden="true" />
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
    </Transition>
  </Teleport>
</template>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: flex;
  align-items: flex-end;
  justify-content: center;
}

/* Il velo è a parte, così sfuma senza far sfumare il pannello. */
.backdrop::before {
  content: '';
  position: absolute;
  inset: 0;
  background: rgb(20 18 15 / 0.3);
}

.panel-enter-active::before {
  transition: opacity var(--panel-in);
}

.panel-leave-active::before {
  transition: opacity var(--panel-out);
}

.panel-enter-from::before,
.panel-leave-to::before {
  opacity: 0;
}

/* Mentre scende, i tocchi passano già a quello che c'è sotto. */
.panel-leave-active {
  pointer-events: none;
}

.sheet {
  position: relative;
  transform: translateY(var(--drag, 0));
  transition: transform var(--panel-out) var(--ease);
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

.panel-enter-active .sheet {
  transition-duration: var(--panel-in);
}

.panel-enter-from .sheet,
.panel-leave-to .sheet {
  transform: translateY(100%);
}

/* Solo mentre il dito lo tiene: in uscita la classe resta, ma il pannello deve scendere. */
.backdrop:not(.panel-leave-active) .sheet.dragging {
  transition: none;
}

.grabber {
  position: absolute;
  top: 6px;
  left: 50%;
  width: 38px;
  height: 5px;
  margin-left: -19px;
  border-radius: 3px;
  background: var(--border);
}

.sheet-header {
  touch-action: none;
  user-select: none;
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

  :root[data-screen='landscape'] .grabber {
    display: none;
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
