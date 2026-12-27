<script setup lang="ts">
/** Messaggio breve in basso, con un pulsante se c'è qualcosa da fare (vedi composables/toast.ts). */
import { motionOn } from '@/motion';

defineProps<{ text: string | null; actionLabel?: string | undefined }>();
const emit = defineEmits<{ action: [] }>();
</script>

<template>
  <Transition name="toast" :css="motionOn" :duration="200">
    <div v-if="text" class="toast" role="status" data-testid="toast">
      <span>{{ text }}</span>
      <button v-if="actionLabel" type="button" data-testid="toast-action" @click="emit('action')">
        {{ actionLabel }}
      </button>
    </div>
  </Transition>
</template>

<style scoped>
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
</style>
