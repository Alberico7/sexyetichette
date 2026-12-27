<script setup lang="ts">
/** Prova completa della LabelWriter 550 collegata: solo comandi di lettura. */
import { computed, ref, shallowRef } from 'vue';
import { APP_BUILD } from '@/app-info';
import { usePrintWarnings } from '@/composables/quick-print';
import StepList from '@/components/StepList.vue';
import { diagLog } from '@/diagnostics/log';
import { runPrinterCheck, type CheckStep } from '@/diagnostics/printer-check';
import { errorMessage } from '@/format';
import { LW550_HEAD } from '@/printer/media';
import { useDiagnosticsStore } from '@/stores/diagnostics';
import { useDocumentStore } from '@/stores/document';
import { usePreviewStore } from '@/stores/preview';
import { usePrinterStore } from '@/stores/printer';

const emit = defineEmits<{ 'go-test': [] }>();
const printer = usePrinterStore();
const store = useDocumentStore();
const preview = usePreviewStore();
const diagnostics = useDiagnosticsStore();
const { overflow } = usePrintWarnings();

const running = ref(false);
const progress = shallowRef<readonly CheckStep[]>([]);
const report = computed(() => diagnostics.printerReport);
const steps = computed(() => (running.value ? progress.value : (report.value?.steps ?? [])));
const connected = computed(() => printer.state === 'connected');

async function start(): Promise<void> {
  const probe = printer.port?.probe();
  if (!probe || running.value) return;
  running.value = true;
  progress.value = [];
  diagLog.add('app', 'Prova LabelWriter 550 avviata');
  try {
    const result = await runPrinterCheck(
      probe,
      {
        app: APP_BUILD,
        env: {
          userAgent: navigator.userAgent,
          secureContext: window.isSecureContext,
          webUsb: 'usb' in navigator,
          screen: `${window.innerWidth}×${window.innerHeight} CSS px, densità ${window.devicePixelRatio}`,
        },
        info: printer.info,
        doc: store.doc,
        head: LW550_HEAD,
        settings: { density: printer.density, copies: printer.copies },
        prepare: async () => await preview.ensure(),
        overflow: overflow.value,
      },
      (s) => (progress.value = [...s]),
    );
    diagnostics.printerReport = result;
    diagLog.add('app', `Prova LabelWriter 550 conclusa: ${result.summary}`);
  } catch (err) {
    diagLog.add('error', 'Prova LabelWriter 550 interrotta', errorMessage(err));
  } finally {
    running.value = false;
  }
}
</script>

<template>
  <p class="intro">
    Controlla la stampante collegata con <strong>soli comandi di lettura</strong>: versione, stato e dati del rotolo,
    ciascuno ripetuto per scoprire risposte instabili. Prepara anche il lavoro di stampa dell’etichetta attuale e lo
    verifica <strong>senza inviarlo</strong>. Non stampa e non fa avanzare la carta.
  </p>

  <div v-if="!connected && !running" class="connect">
    <p>Collega prima la LabelWriter 550.</p>
    <button
      type="button"
      class="primary"
      data-testid="check-connect"
      :disabled="printer.state === 'connecting'"
      @click="printer.connect()"
    >
      {{ printer.state === 'connecting' ? 'Collegamento…' : 'Collega' }}
    </button>
  </div>

  <section
    v-if="report && !running"
    class="summary"
    :class="report.problems.some((p) => p.severity === 'grave') ? 'fail' : report.problems.length ? 'warn' : 'ok'"
    data-testid="check-summary"
    role="status"
  >
    <strong>{{ report.summary }}</strong>
    <ul v-if="report.problems.length">
      <li v-for="(p, i) in report.problems" :key="i" :class="p.severity">{{ p.message }}</li>
    </ul>
  </section>
  <button v-if="report && !running" type="button" data-testid="check-go-test" @click="emit('go-test')">
    Vai alla stampa di prova →
  </button>

  <StepList v-if="steps.length" :steps="steps" data-testid="check-steps" />

  <div class="actions">
    <button type="button" class="primary" data-testid="check-start" :disabled="!connected || running" @click="start">
      {{ running ? 'Prova in corso…' : report ? 'Ripeti la prova' : 'Avvia la prova' }}
    </button>
  </div>
</template>

<style scoped>
.intro,
.connect p {
  margin: 0;
  font-size: 0.95rem;
}

.connect {
  display: grid;
  gap: 8px;
}

.summary {
  padding: 10px 12px;
  border-radius: var(--radius);
}

.summary ul {
  margin: 6px 0 0;
  padding-left: 18px;
}

.summary.ok {
  background: color-mix(in srgb, var(--ok) 15%, var(--surface));
}

.summary.warn {
  background: color-mix(in srgb, var(--warn) 15%, var(--surface));
}

.summary.fail {
  background: color-mix(in srgb, var(--danger) 12%, var(--surface));
}

.summary li.grave {
  font-weight: 600;
}

.actions {
  display: grid;
  gap: 8px;
}
</style>
