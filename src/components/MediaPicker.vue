<script setup lang="ts">
import { computed, ref } from 'vue';
import ShareActions from '@/components/ShareActions.vue';
import UiIcon from '@/components/UiIcon.vue';
import { mediaReadToText } from '@/diagnostics/media-read';
import { toHex } from '@/diagnostics/hex';
import type { ContentDirection, MediaFormat } from '@/model/types';
import { CATALOG, allSkus, customMedia, sameMediaSize } from '@/printer/media';
import { useDocumentStore } from '@/stores/document';
import { usePrinterStore } from '@/stores/printer';

const emit = defineEmits<{ diagnostics: [] }>();
const store = useDocumentStore();
const printer = usePrinterStore();
const failure = computed(() => (printer.mediaRead && !printer.mediaRead.ok ? printer.mediaRead : null));
const failureText = () => (printer.mediaRead ? mediaReadToText(printer.mediaRead) : '');
const rereading = ref(false);
const query = ref('');

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase();
  if (!q) return CATALOG;
  return CATALOG.filter((m) => m.name.toLowerCase().includes(q) || allSkus(m).some((s) => s.toLowerCase().includes(q)));
});

const customWidth = ref(57);
const customLength = ref<number | null>(32);

function choose(media: MediaFormat): void {
  store.setMedia(media);
}

function chooseCustom(): void {
  const w = Number(customWidth.value);
  const l = customLength.value ? Number(customLength.value) : undefined;
  if (!(w >= 5 && w <= 57)) return;
  choose(customMedia(w, l));
}

const mismatch = computed(() => printer.detected && !sameMediaSize(printer.detected.media, store.doc.media));

function setDirection(d: ContentDirection): void {
  store.setDirection(d);
}

async function reread(): Promise<void> {
  rereading.value = true;
  try {
    const found = await printer.readMedia();
    if (found) choose(found.media);
  } finally {
    rereading.value = false;
  }
}
</script>

<template>
  <div class="detected card" data-testid="media-detected">
    <template v-if="printer.detected">
      <div>
        <strong>Rotolo rilevato:</strong> {{ printer.detected.media.name }}
        <small v-if="printer.detected.sku"> (codice {{ printer.detected.sku }})</small>
      </div>
      <p v-if="mismatch" class="warn">
        Il formato scelto è diverso dal rotolo inserito: la stampante userà comunque le misure del rotolo.
      </p>
      <button v-if="mismatch" type="button" class="primary" @click="choose(printer.detected.media)">
        Usa il rotolo rilevato
      </button>
    </template>
    <template v-else-if="printer.state === 'connected' && failure">
      <p class="warn" data-testid="media-read-failed">
        Non è stato possibile leggere il rotolo: scegli il formato dall'elenco.
      </p>
      <p class="cause" data-testid="media-read-cause">{{ failure.message }}</p>
      <details>
        <summary>Dettagli</summary>
        <dl>
          <dt>Causa</dt>
          <dd>{{ failure.reason }}</dd>
          <dt>Messaggio tecnico</dt>
          <dd>{{ failure.detail }}</dd>
          <dt>Tentativi</dt>
          <dd>{{ failure.attempts }}</dd>
          <template v-if="failure.bytes">
            <dt>Byte ricevuti ({{ failure.bytes.length }})</dt>
            <dd>{{ toHex(failure.bytes) }}</dd>
          </template>
        </dl>
      </details>
      <ShareActions
        title="Rubeculabel – lettura del rotolo"
        :text="failureText"
        copy-label="Copia dettagli"
        testid="media-read"
      />
    </template>
    <template v-else-if="printer.state === 'disconnected'">
      <p class="muted">
        Collega la stampante per rilevare il rotolo automaticamente, oppure scegli il formato qui sotto.
      </p>
    </template>
    <div v-if="printer.state === 'connected'" class="row">
      <button type="button" class="grow" data-testid="media-reread" :disabled="rereading" @click="reread">
        {{ rereading ? 'Lettura…' : 'Rileggi il rotolo' }}
      </button>
      <button type="button" class="grow" data-testid="media-diagnostics" @click="emit('diagnostics')">
        Diagnostica
      </button>
    </div>
  </div>

  <div class="field">
    Verso del contenuto
    <div class="segmented" role="group" aria-label="Verso del contenuto">
      <button type="button" :aria-pressed="store.doc.direction === 'along'" @click="setDirection('along')">
        Lungo il rotolo
      </button>
      <button type="button" :aria-pressed="store.doc.direction === 'across'" @click="setDirection('across')">
        Attraverso il rotolo
      </button>
    </div>
  </div>

  <label v-if="store.doc.media.lengthMm === undefined" class="field">
    Lunghezza dell'etichetta continua (mm)
    <input
      type="number"
      inputmode="decimal"
      min="10"
      max="500"
      :value="store.doc.continuousLengthMm"
      @change="store.setContinuousLength(Number(($event.target as HTMLInputElement).value))"
    />
  </label>

  <label class="field">
    Cerca formato o codice
    <input v-model="query" type="text" inputmode="search" placeholder="es. 30252, 89×28, indirizzo" />
  </label>

  <ul class="list card" role="listbox" aria-label="Formati">
    <li v-for="m in filtered" :key="m.id">
      <button
        type="button"
        role="option"
        :aria-selected="m.id === store.doc.media.id"
        :class="{ current: m.id === store.doc.media.id }"
        @click="choose(m)"
      >
        <span class="name">{{ m.name }}</span>
        <small v-if="m.skus?.length">{{ m.skus.join(', ') }}</small>
        <UiIcon v-if="m.id === store.doc.media.id" name="check" class="tick" />
      </button>
    </li>
  </ul>

  <fieldset class="custom card">
    <legend>Formato personalizzato</legend>
    <div class="row">
      <label class="field grow">
        Larghezza (mm)
        <input v-model.number="customWidth" type="number" inputmode="decimal" min="5" max="57" />
      </label>
      <label class="field grow">
        Lunghezza (mm, vuoto = continuo)
        <input v-model.number="customLength" type="number" inputmode="decimal" min="5" max="500" />
      </label>
    </div>
    <button type="button" @click="chooseCustom">Usa formato personalizzato</button>
  </fieldset>
</template>

<style scoped>
.detected {
  display: grid;
  gap: 8px;
  padding: 14px;
}

.detected p {
  margin: 0;
}

.warn {
  color: var(--warn);
}

.cause {
  font-size: 0.92rem;
}

details {
  font-size: 0.85rem;
}

dl {
  margin: 4px 0 0;
}

dt {
  color: var(--muted);
}

dd {
  margin: 0 0 4px;
  overflow-wrap: anywhere;
  font-family: ui-monospace, monospace;
}

.muted {
  color: var(--muted);
}

.list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  overflow: hidden;
}

/* Riga sottile fra un formato e l'altro, allineata alla scritta. */
.list li + li {
  background: linear-gradient(var(--border), var(--border)) 16px 0 / 100% 1px no-repeat;
}

.list button {
  width: 100%;
  text-align: left;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 24px;
  align-items: center;
  column-gap: 8px;
  padding: 9px 14px 9px 16px;
  border-radius: 0;
  background: transparent;
}

.list button:focus-visible {
  outline-offset: -3px;
}

.tick {
  grid-area: 1 / 2 / span 2;
  color: var(--accent);
}

.list .current .name {
  font-weight: 700;
}

.list small {
  grid-column: 1;
  color: var(--muted);
}

.custom {
  min-width: 0;
  margin: 0;
  border: 0;
  padding: 14px;
  display: grid;
  gap: 10px;
}

/* «float»: il titolo sta dentro il riquadro, non sul bordo. */
.custom legend {
  float: left;
  padding: 0;
  font-weight: 600;
}

/* Orizzontale con la tastiera aperta: la ricerca e i primi risultati restano in vista (docs/2026-11-08-orizzontale-tastiera.md). */
@media (max-height: 260px) {
  :root[data-screen='landscape'] .detected {
    display: none;
  }
}
</style>
