<script setup lang="ts">
/**
 * Pannello «Diagnostica USB»: verifica con qualsiasi dispositivo che il browser
 * possa vederlo, aprirlo e prenderne il controllo. Non invia dati.
 */
import { computed, onMounted, ref } from 'vue';
import ShareActions from '@/components/ShareActions.vue';
import StepList from '@/components/StepList.vue';
import { diagLog } from '@/diagnostics/log';
import { errorMessage } from '@/format';
import {
  checkBrowser,
  endpointText,
  reportToText,
  runDiagnostics,
  type DiagnosticStep,
  type Environment,
} from '@/printer/usb-diagnostics';
import { useDiagnosticsStore } from '@/stores/diagnostics';

const env: Environment = {
  secureContext: window.isSecureContext,
  userAgent: navigator.userAgent,
  usb: 'usb' in navigator && navigator.usb ? navigator.usb : null,
};

const diagnostics = useDiagnosticsStore();
const preSteps = ref<DiagnosticStep[]>([]);
const report = computed(() => diagnostics.usbReport);
const running = ref(false);
const note = ref<string | null>(null);

onMounted(async () => {
  preSteps.value = await checkBrowser(env);
});

async function start(): Promise<void> {
  running.value = true;
  note.value = null;
  try {
    // Nuova lettura dei passaggi preliminari: il selettore deve partire subito dal tocco.
    const pre = preSteps.value.map((s) => ({ ...s }));
    const result = await runDiagnostics(env, pre);
    diagnostics.usbReport = result;
    diagLog.add(
      'app',
      `Diagnostica USB: ${result.outcome}`,
      result.device ? `${result.device.vendorId}:${result.device.productId}` : undefined,
    );
  } finally {
    running.value = false;
  }
}

const reportText = () => (report.value ? reportToText(report.value) : '');

async function forget(): Promise<void> {
  const device = report.value?.usbDevice;
  if (!device) return;
  try {
    if ('forget' in device && typeof device.forget === 'function') {
      await device.forget();
      note.value = 'Autorizzazione revocata: il sito non può più usare questo dispositivo.';
    } else {
      note.value = 'Questo browser non permette di revocare l’autorizzazione da qui: usa le impostazioni del sito.';
    }
  } catch (err) {
    note.value = `Revoca non riuscita: ${errorMessage(err)}`;
  }
}

const steps = () => report.value?.steps ?? preSteps.value;
</script>

<template>
  <p class="intro">
    Verifica con <strong>qualsiasi dispositivo USB</strong> (anche una stampante di casa) che il telefono, il cavo e il
    browser permettano di comunicare con una stampante. <strong>Non viene inviato nessun dato</strong>: il dispositivo
    non stampa e non cambia stato.
  </p>

  <p
    v-if="report"
    class="summary"
    :class="report.outcome === 'ok' ? 'ok' : 'fail'"
    role="status"
    data-testid="diag-summary"
  >
    {{ report.summary }}
  </p>

  <StepList :steps="steps()" data-testid="diag-steps" />

  <section v-if="report?.device" class="device" data-testid="diag-device">
    <h3>Dispositivo</h3>
    <p>
      {{ report.device.manufacturerName }} – {{ report.device.productName }}<br />
      <small
        >ID {{ report.device.vendorId }}:{{ report.device.productId }} · USB {{ report.device.usbVersion }} · versione
        {{ report.device.deviceVersion }}</small
      >
    </p>
    <p v-if="report.device.labelWriter" class="lw">{{ report.device.labelWriter }}</p>
    <ul>
      <li v-for="i in report.device.interfaces" :key="i.number">
        Interfaccia {{ i.number }}: {{ i.className }}
        <small v-if="i.endpoints.length"> · {{ i.endpoints.map(endpointText).join(', ') }}</small>
      </li>
    </ul>
  </section>

  <p v-if="note" class="note" role="status">{{ note }}</p>

  <div class="actions">
    <button type="button" class="primary" data-testid="diag-start" :disabled="running || !env.usb" @click="start">
      {{ running ? 'Prova in corso…' : report ? 'Prova un altro dispositivo' : 'Scegli un dispositivo' }}
    </button>
    <template v-if="report">
      <ShareActions
        title="Rubeculabel – diagnostica USB"
        :text="reportText"
        copy-label="Copia risultati"
        testid="diag"
      />
      <button v-if="report.usbDevice" type="button" data-testid="diag-forget" @click="forget">
        Dimentica questo dispositivo
      </button>
    </template>
  </div>
</template>

<style scoped>
.intro {
  margin: 0;
  font-size: 0.95rem;
}

.device {
  border-radius: var(--radius-group);
  background: var(--surface);
  padding: 12px 14px;
}

.device h3 {
  margin: 0 0 4px;
  font-size: 1rem;
}

.device p,
.device ul {
  margin: 0 0 4px;
}

.device small {
  color: var(--muted);
}

.lw {
  font-weight: 600;
  color: var(--accent);
}

.summary {
  margin: 0;
  padding: 10px 12px;
  border-radius: var(--radius);
  font-weight: 600;
}

.summary.ok {
  background: color-mix(in srgb, var(--ok) 15%, var(--surface));
}

.summary.fail {
  background: color-mix(in srgb, var(--warn) 15%, var(--surface));
}

.note {
  margin: 0;
  color: var(--muted);
}

.actions {
  display: grid;
  gap: 8px;
}
</style>
