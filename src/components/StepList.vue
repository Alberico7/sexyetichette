<script setup lang="ts">
/** Elenco dei passaggi di una prova della diagnostica, con l'esito e i dettagli apribili. */
import type { DetailRow } from '@/printer/types';

defineProps<{
  steps: readonly {
    id: string;
    title: string;
    state: keyof typeof ICONS;
    message: string;
    /** Durata in millisecondi. */
    ms?: number;
    /** Dettagli come righe con nome e valore… */
    details?: DetailRow[];
    /** …oppure come testo unico. */
    detail?: string;
  }[];
}>();
</script>

<script lang="ts">
const ICONS = { ok: '✓', warn: '!', fail: '✗', info: 'i', skip: '–' } as const;
</script>

<template>
  <ol class="steps">
    <li v-for="s in steps" :key="s.id" :class="s.state">
      <span class="icon" aria-hidden="true">{{ ICONS[s.state] }}</span>
      <div class="body">
        <strong>{{ s.title }}</strong>
        <span
          >{{ s.message }}<small v-if="s.ms !== undefined"> · {{ s.ms }} ms</small></span
        >
        <details v-if="s.details?.length || s.detail">
          <summary>Dettagli</summary>
          <dl v-if="s.details?.length">
            <template v-for="(d, i) in s.details" :key="i">
              <dt>{{ d.label }}</dt>
              <dd>{{ d.value }}</dd>
            </template>
          </dl>
          <code v-if="s.detail">{{ s.detail }}</code>
        </details>
      </div>
    </li>
  </ol>
</template>

<style scoped>
.steps {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 8px;
}

.steps li {
  display: grid;
  grid-template-columns: 28px 1fr;
  gap: 8px;
  padding: 10px 12px;
  border-radius: var(--radius);
  background: var(--surface);
}

.icon {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-weight: 700;
  background: var(--surface-2);
}

.ok .icon {
  background: var(--ok);
  color: var(--surface);
}

.warn .icon {
  background: var(--warn);
  color: var(--surface);
}

.fail .icon {
  background: var(--danger);
  color: var(--surface);
}

.body {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.body small {
  color: var(--muted);
}

dl {
  margin: 4px 0 0;
  display: grid;
  gap: 2px;
  font-size: 0.82rem;
}

dt {
  color: var(--muted);
}

dd {
  margin: 0 0 4px;
  overflow-wrap: anywhere;
  font-family: ui-monospace, monospace;
}

code {
  display: block;
  white-space: pre-wrap;
  word-break: break-word;
  font-size: 0.8rem;
  color: var(--muted);
}
</style>
