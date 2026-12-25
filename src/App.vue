<script setup lang="ts">
/**
 * Schema della pagina e pannelli. Le singole parti stanno nei loro moduli:
 * barra in basso (ActionBar), pulsanti di stampa (PrintButtons), stampa rapida,
 * rotolo letto, messaggio breve e avvio in sottofondo (composables/).
 * Vedi docs/2026-11-06-riordino-app-vue.md.
 */
import { computed, defineAsyncComponent, ref, watch } from 'vue';
import ActionBar from '@/components/ActionBar.vue';
import BottomSheet from '@/components/BottomSheet.vue';
import CopiesPicker from '@/components/CopiesPicker.vue';
import ErrorBanner from '@/components/ErrorBanner.vue';
import LabelEditor from '@/components/LabelEditor.vue';
import MediaPicker from '@/components/MediaPicker.vue';
import PrintSheet from '@/components/PrintSheet.vue';
import PrinterBar from '@/components/PrinterBar.vue';
import RecentSheet from '@/components/RecentSheet.vue';
import TextDock from '@/components/TextDock.vue';
import UiIcon from '@/components/UiIcon.vue';
import { useQuickPrint } from '@/composables/quick-print';
import { useRollMedia } from '@/composables/roll-media';
import { useBackgroundStartup } from '@/composables/startup';
import { useToast } from '@/composables/toast';
import { elementContent } from '@/model/elements';
import type { LabelDocument } from '@/model/types';
import { checkEnvironment } from '@/printer/errors';
import { useBackClosesPanel } from '@/pwa/back-button';
import { applyUpdate, updateReady } from '@/pwa/update';
import { useDocumentStore } from '@/stores/document';
import { usePreviewStore } from '@/stores/preview';
import { usePrinterStore } from '@/stores/printer';
import { diagLog } from '@/diagnostics/log';
import { PANEL_MS, blurInside, motionOn } from '@/motion';
import { viewportInfo } from '@/screen-shape';

// Diagnostica USB: caricata solo quando serve.
const DiagnosticsPanel = defineAsyncComponent(() => import('@/components/DiagnosticsPanel.vue'));
const DiagnosticsShare = defineAsyncComponent(() => import('@/components/DiagnosticsShare.vue'));

// Il pannello di simulazione esiste solo nella build di sviluppo.
const DevPanel = import.meta.env.DEV ? defineAsyncComponent(() => import('@/components/DevPanel.vue')) : null;

type Sheet = 'none' | 'text' | 'media' | 'print' | 'copies' | 'recent' | 'diagnostics';

const store = useDocumentStore();
const printer = usePrinterStore();
const quick = useQuickPrint();
const toast = useToast();
// Avvia il calcolo dell'anteprima in sottofondo fin dall'apertura.
usePreviewStore();
useRollMedia();
useBackgroundStartup();

// Con «?diagnostica» nell'indirizzo si apre subito la diagnostica USB.
const sheet = ref<Sheet>(new URLSearchParams(location.search).has('diagnostica') ? 'diagnostics' : 'none');
/** Il pannello Testo è stato aperto da «+ Testo»: la tastiera compare subito. */
const focusText = ref(false);
const envError = checkEnvironment();

/** Elemento con il pannello in basso: testo o codice a barre (docs/2026-11-24-codici-a-barre.md). */
const selectedText = computed(() => store.selected);
const textOpen = computed(() => sheet.value === 'text' && !!selectedText.value);

function addText(): void {
  if (textOpen.value) store.removeIfEmpty(store.selectedId);
  store.addText();
  focusText.value = true;
  sheet.value = 'text';
}

/** Nuovo codice a barre, con il pannello aperto (docs/2026-11-24-codici-a-barre.md). */
function addBarcode(): void {
  if (textOpen.value) store.removeIfEmpty(store.selectedId);
  store.addBarcode();
  focusText.value = true;
  sheet.value = 'text';
}

function openEdit(id: string): void {
  store.select(id);
  focusText.value = false;
  sheet.value = 'text';
}

/** Chiude il pannello Testo; un testo rimasto vuoto viene eliminato. */
function closeText(): void {
  store.removeIfEmpty(store.selectedId);
  sheet.value = 'none';
}

function openPrint(): void {
  if (sheet.value === 'text') store.removeIfEmpty(store.selectedId);
  sheet.value = 'print';
}

/**
 * Stampa rapida: stampa subito, senza anteprima. Se c'è un avviso da vedere
 * (stampante non pronta, etichetta vuota…) apre l'anteprima con le copie scelte.
 */
async function quickPrint(copies = 1): Promise<void> {
  if (sheet.value === 'text') store.removeIfEmpty(store.selectedId);
  if (sheet.value === 'text' || sheet.value === 'copies') sheet.value = 'none';
  const result = await quick.print(copies);
  if (result === 'preview') {
    printer.copies = copies;
    sheet.value = 'print';
  } else if (result === 'printed') {
    onPrinted(copies);
  }
}

/** «Elimina», con «Annulla» nel messaggio se c'era scritto qualcosa (docs/2026-12-25-interfaccia-morbida.md). */
function removeSelected(): void {
  const index = store.doc.elements.findIndex((e) => e.id === store.selectedId);
  const removed = store.doc.elements[index];
  const { media, direction } = store.doc;
  if (removed) store.removeElement(removed.id);
  if (sheet.value === 'text') sheet.value = 'none';
  if (removed && elementContent(removed).trim() !== '') {
    toast.show('Eliminato', {
      label: 'Annulla',
      run: () => store.restoreElement(removed, index, { media, direction }),
    });
  }
}

function onPrinted(copies = 1): void {
  sheet.value = 'none';
  // Lavoro finito: nessun testo selezionato, la barra mostra di nuovo «Recenti».
  store.select(null);
  const o = printer.lastOutcome;
  if (o?.stopped) toast.show(`Fermata: stampate ${o.sent} ${o.sent === 1 ? 'copia' : 'copie'} su ${o.total}`);
  else toast.show(copies > 1 ? `Stampate ${copies} copie ✓` : 'Stampata ✓');
}

// Registro della diagnostica: perché si chiude il pannello del testo (docs/2026-11-08-orizzontale-tastiera.md).
watch(textOpen, (open, wasOpen) => {
  if (!wasOpen || open) return;
  const why = sheet.value !== 'text' ? `pannello «${sheet.value}»` : 'nessun testo selezionato';
  diagLog.add('app', `Pannello del testo chiuso: ${why}`, viewportInfo());
});

// Un pannello aperto copre l'avviso: lo tolgo.
watch(sheet, (s) => {
  if (s !== 'none') toast.show(null);
});

// Tasto indietro: chiude il pannello aperto (docs/2026-11-10-pwa.md). Il testo conta come
// aperto solo se c'è un testo selezionato, cioè se il pannello si vede.
const panelOpen = computed(() => (sheet.value === 'text' ? textOpen.value : sheet.value !== 'none'));
useBackClosesPanel(panelOpen, () => {
  if (sheet.value === 'text') closeText();
  else sheet.value = 'none';
});

/** «Aggiorna» aspetta la fine di una stampa. */
const printing = computed(() => quick.printing.value || printer.state === 'printing');

function openRecent(doc: LabelDocument): void {
  store.replaceDocument(doc);
  sheet.value = 'none';
}

function reprintRecent(doc: LabelDocument): void {
  store.replaceDocument(doc);
  sheet.value = 'print';
}
</script>

<template>
  <div class="app" :class="{ editing: textOpen && selectedText }">
    <PrinterBar @diagnostics="sheet = 'diagnostics'" />

    <div v-if="envError" class="env-error" role="alert">
      <strong>{{ envError.title }}</strong>
      <p>{{ envError.hint }}</p>
      <button type="button" data-testid="open-diagnostics" @click="sheet = 'diagnostics'">
        Apri la diagnostica USB
      </button>
    </div>
    <ErrorBanner
      v-if="printer.error"
      :error="printer.error"
      :can-recover="printer.state === 'connected'"
      @dismiss="printer.clearError()"
      @recover="printer.recover()"
      @diagnostics="sheet = 'diagnostics'"
    />
    <div v-if="updateReady" class="update" role="status" data-testid="update-banner">
      <span>Nuova versione disponibile</span>
      <button type="button" class="primary" data-testid="update-apply" :disabled="printing" @click="applyUpdate()">
        {{ printing ? 'Dopo la stampa' : 'Aggiorna' }}
      </button>
    </div>
    <component :is="DevPanel" v-if="DevPanel" />

    <!-- In verticale «stage» non esiste per il layout (display: contents); in orizzontale affianca etichetta e testo. -->
    <div class="stage" :class="{ 'text-open': textOpen && selectedText }">
      <main class="workspace">
        <button v-if="!textOpen" type="button" class="media-chip" data-testid="media-chip" @click="sheet = 'media'">
          <span class="media-name">{{ store.doc.media.name }}</span>
          <UiIcon name="chevron" />
        </button>
        <LabelEditor @edit="openEdit" />
        <p v-if="store.doc.elements.length === 0" class="hint">Tocca «+ Testo» per scrivere sull'etichetta.</p>
      </main>

      <Transition name="dock" :css="motionOn" :duration="PANEL_MS" @before-leave="blurInside">
        <TextDock
          v-if="textOpen && selectedText"
          :element="selectedText"
          :autofocus="focusText"
          :printing="quick.printing.value"
          @remove="removeSelected"
          @done="closeText"
          @print="quickPrint()"
          @copies="sheet = 'copies'"
        />
      </Transition>

      <ActionBar
        v-if="!(textOpen && selectedText)"
        :selected="!!store.selectedId"
        :can-edit="!!selectedText"
        :printing="quick.printing.value"
        @add-text="addText"
        @add-barcode="addBarcode"
        @recent="sheet = 'recent'"
        @edit="store.selectedId && openEdit(store.selectedId)"
        @remove="removeSelected"
        @preview="openPrint"
        @print="quickPrint()"
        @copies="sheet = 'copies'"
      />
    </div>

    <Transition name="toast" :css="motionOn" :duration="200">
      <div v-if="toast.text.value" class="toast" role="status" data-testid="toast">
        <span>{{ toast.text.value }}</span>
        <button v-if="toast.action.value" type="button" data-testid="toast-action" @click="toast.runAction()">
          {{ toast.action.value.label }}
        </button>
      </div>
    </Transition>

    <BottomSheet :open="sheet === 'media'" title="Formato etichetta" @close="sheet = 'none'">
      <MediaPicker @diagnostics="sheet = 'diagnostics'" />
    </BottomSheet>
    <BottomSheet :open="sheet === 'copies'" title="Quante copie?" @close="sheet = 'none'">
      <CopiesPicker v-if="sheet === 'copies'" @print="quickPrint" />
    </BottomSheet>

    <BottomSheet :open="sheet === 'print'" title="Anteprima e stampa" @close="sheet = 'none'">
      <PrintSheet :active="sheet === 'print'" @printed="onPrinted" />
    </BottomSheet>
    <BottomSheet :open="sheet === 'recent'" title="Recenti" @close="sheet = 'none'">
      <RecentSheet @open="openRecent" @reprint="reprintRecent" />
    </BottomSheet>
    <BottomSheet :open="sheet === 'diagnostics'" title="Diagnostica" @close="sheet = 'none'">
      <DiagnosticsPanel v-if="sheet === 'diagnostics'" />
      <template #footer>
        <DiagnosticsShare v-if="sheet === 'diagnostics'" />
      </template>
    </BottomSheet>
  </div>
</template>

<style scoped>
.app {
  position: relative;
  height: 100dvh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.workspace {
  position: relative;
  flex: 1 1 auto;
  min-height: 96px;
}

.media-chip {
  position: absolute;
  top: 8px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 2;
  max-width: calc(100% - 24px);
  min-height: 40px;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 0 10px 0 16px;
  border-radius: 999px;
  background: var(--surface);
  font-size: 0.9rem;
  font-weight: 600;
  box-shadow: 0 2px 10px rgb(0 0 0 / 0.1);
}

.media-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.media-chip .ui-icon {
  width: 20px;
  height: 20px;
}

.hint {
  position: absolute;
  bottom: 8px;
  left: 12px;
  right: 12px;
  margin: 0;
  text-align: center;
  color: var(--muted);
  font-size: 0.9rem;
  pointer-events: none;
}

.env-error {
  margin: 8px 12px 0;
  padding: 14px;
  border-radius: var(--radius-group);
  background: color-mix(in srgb, var(--danger) 10%, var(--surface));
}

.update {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 8px 12px 0;
  padding: 6px 6px 6px 12px;
  border-radius: var(--radius-group);
  background: var(--surface);
  font-weight: 600;
}

.env-error p {
  margin: 4px 0 0;
}

.toast {
  position: fixed;
  left: 50%;
  bottom: calc(86px + var(--safe-bottom));
  transform: translateX(-50%);
  z-index: 60;
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 18px;
  border-radius: 999px;
  background: var(--text);
  color: var(--bg);
  max-width: calc(100% - 32px);
}

/* Il pannello del testo sale di poco e sfuma: la casella attiva resta sempre dentro lo schermo. */
.app .dock-enter-active {
  transition:
    transform var(--panel-in) var(--ease),
    opacity 160ms;
}

.app .dock-enter-from {
  opacity: 0;
  transform: translateY(48px);
}

/* Mentre scende sta sopra la barra in basso, che c'è già e si può toccare. */
.app .dock-leave-active {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 3;
  pointer-events: none;
}

.app .dock-leave-to {
  transform: translateY(100%);
}

.toast-enter-active,
.toast-leave-active {
  transition:
    transform 200ms var(--ease),
    opacity 200ms;
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translate(-50%, 12px);
}

.toast-leave-active {
  pointer-events: none;
}

.toast button {
  margin-right: -18px;
  border-radius: 999px;
  background: transparent;
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.stage {
  display: contents;
}

/* Orizzontale su telefono (docs/2026-11-08-orizzontale.md). Il verticale non cambia. */
@media (max-height: 600px) {
  :root[data-screen='landscape'] .stage {
    position: relative;
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
  }

  :root[data-screen='landscape'] .stage.text-open {
    flex-direction: row;
  }

  /* A destra il pannello del testo entra ed esce di lato. */
  :root[data-screen='landscape'] .app .dock-enter-from {
    transform: translateX(48px);
  }

  :root[data-screen='landscape'] .app .dock-leave-active {
    top: 0;
    left: auto;
  }

  :root[data-screen='landscape'] .app .dock-leave-to {
    transform: translateX(100%);
  }

  /* Formato sopra, etichetta in mezzo, aiuto sotto: niente sovrapposizioni. */
  :root[data-screen='landscape'] .workspace {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    min-width: 0;
    min-height: 0;
    padding: 6px 0 4px;
  }

  :root[data-screen='landscape'] .media-chip {
    position: static;
    transform: none;
    flex: none;
    min-height: 36px;
  }

  :root[data-screen='landscape'] .workspace > .editor {
    flex: 1 1 0;
    min-height: 0;
    height: auto;
  }

  :root[data-screen='landscape'] .hint {
    position: static;
    flex: none;
  }
}
/*
 * Mentre si scrive con la tastiera aperta e lo spazio è poco, la barra in alto si nasconde
 * (docs/2026-11-08-orizzontale-tastiera.md): orizzontale fino a 260 punti, verticale fino a 480
 * (telefoni piccoli; Pixel e Realme in verticale hanno circa 520–560 punti e non cambiano).
 */
@media (max-height: 260px) {
  :root[data-screen='landscape'] .app.editing > .bar {
    display: none;
  }
}

@media (max-height: 480px) {
  :root[data-screen='portrait'] .app.editing > .bar {
    display: none;
  }
}

/* Modo leggero: niente ombre (docs/2026-12-12-modo-leggero.md). */
:root[data-leggero] .media-chip {
  box-shadow: none;
}
</style>
