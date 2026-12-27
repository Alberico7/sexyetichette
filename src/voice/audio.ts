/**
 * Audio per la dettatura: Vosk vuole
 * campioni mono a 16 kHz. Vedi docs/2026-11-10-dettatura.md.
 */
import { decimal } from '@/format';

export const TARGET_RATE = 16000;

/**
 * Cambia la frequenza di campionamento. Scendendo (es. 48 → 16 kHz) ogni campione
 * è la media dei campioni originali che copre: un filtro semplice che evita la
 * maggior parte del rumore di aliasing. Salendo interpola linearmente.
 */
export function resample(input: Float32Array, fromRate: number, toRate = TARGET_RATE): Float32Array {
  if (fromRate === toRate) return input.slice();
  const outLength = Math.round((input.length * toRate) / fromRate);
  const out = new Float32Array(outLength);
  const ratio = fromRate / toRate;
  if (ratio > 1) {
    for (let i = 0; i < outLength; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(input.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
      let sum = 0;
      for (let j = start; j < end; j++) sum += input[j]!;
      out[i] = sum / (end - start);
    }
  } else {
    for (let i = 0; i < outLength; i++) {
      const pos = i * ratio;
      const j = Math.floor(pos);
      const a = input[j] ?? 0;
      const b = input[j + 1] ?? a;
      out[i] = a + (b - a) * (pos - j);
    }
  }
  return out;
}

/** Durata in millisecondi di `samples` campioni a `rate` Hz. */
export function durationMs(samples: number, rate = TARGET_RATE): number {
  return (samples / rate) * 1000;
}

/** «12,3 MB». */
export function megabytes(bytes: number): string {
  return `${decimal(bytes / 1e6, 1)} MB`;
}
