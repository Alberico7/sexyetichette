/**
 * Dettatura con Vosk (modello italiano 0.22) e il microfono del telefono.
 * Caricato solo alla prima dettatura: vosk-browser pesa 5,8 MB.
 * Vedi docs/2026-11-10-dettatura.md.
 */
import { Model } from 'vosk-browser';
import { diagLog } from '@/diagnostics/log';
import { startActiveTimeout } from './active-timeout';
import { TARGET_RATE, durationMs, resample } from './audio';
import type { VoiceEngine, VoiceProgress, VoiceResult } from './engine';
import { voiceModelUrl } from './model-cache';
import { pruneVoskArchive } from './vosk-archive';
import { ensureVoskModel } from './vosk-model';
import { STOP_GRACE_MS, openVoskModel, openVoskModelSource, stopVoskModel } from './vosk-source';

type Recognizer = InstanceType<Model['KaldiRecognizer']>;

/**
 * Raccolta dell'audio fuori dal filo principale della pagina (AudioWorklet, al posto del
 * vecchio ScriptProcessorNode). Manda pezzi da 1024 campioni; con «flush» consegna anche
 * l'ultimo pezzo, quando si lascia il pulsante. Caricato come Blob: niente file in più.
 * Vedi docs/2026-11-10-manutenibilita.md (punto 6).
 */
const CAPTURE = 'rubeculabel-capture';
const CAPTURE_WORKLET = `
class Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(1024);
    this.n = 0;
    this.port.onmessage = () => this.send();
  }
  send() {
    if (this.n) this.port.postMessage(this.buf.slice(0, this.n));
    this.n = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      for (let i = 0; i < ch.length; i++) {
        this.buf[this.n++] = ch[i];
        if (this.n === this.buf.length) this.send();
      }
    }
    return true;
  }
}
registerProcessor('${CAPTURE}', Capture);
`;

/**
 * Tempo massimo per avere la frase dopo aver lasciato il pulsante. Largo di proposito: su
 * Vanadium senza JIT il riconoscimento ha richiesto fino a 27 s.
 */
export const RESULT_TIMEOUT_MS = 120_000;

/** Chiude senza errori anche un AudioContext già chiuso. */
const closeContext = (ctx: AudioContext | null) => void ctx?.close().catch(() => {});
const stopTracks = (stream: MediaStream | null) => stream?.getTracks().forEach((t) => t.stop());

export class VoskVoice implements VoiceEngine {
  private ready: Promise<void> | null = null;
  private model: Model | null = null;
  /** Chiuso con `release()`: un caricamento ancora in corso chiude il modello appena pronto. */
  private released = false;
  private rec: Recognizer | null = null;
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private capture: AudioWorkletNode | null = null;
  private listening = false;
  private samples = 0;
  private segments: string[] = [];
  private onPartial: ((text: string) => void) | null = null;
  /** Chiude l'attesa della frase finita, con il testo o con un errore. */
  private finishing: ((result: string | Error) => void) | null = null;
  /** L'ultima frase chiesta al worker: la successiva aspetta il suo turno. */
  private lastResult: Promise<string | Error> = Promise.resolve('');
  /** Cambia a ogni apertura e chiusura del microfono: un'apertura superata si ferma da sola. */
  private micTurn = 0;

  constructor(private readonly resultTimeoutMs = RESULT_TIMEOUT_MS) {}

  prepare(onProgress?: VoiceProgress): Promise<void> {
    this.ready ??= this.load(onProgress ?? (() => {})).catch((e: unknown) => {
      this.ready = null; // si potrà riprovare
      throw e;
    });
    return this.ready;
  }

  private async load(onProgress: VoiceProgress): Promise<void> {
    // Indirizzo fisso e pulizia dell'archivio: niente copie accumulate del modello
    // (docs/2026-11-24-vosk-copie-del-modello.md).
    const { model } = await openVoskModelSource<Model>(
      {
        fixedUrl: voiceModelUrl(),
        prune: (keep) => pruneVoskArchive(keep),
        serviceWorkerControls: () => !!navigator.serviceWorker?.controller,
        ensureInCache: (p) => ensureVoskModel(p),
        modelBlob: async (p) => (await ensureVoskModel(p, true)).blob!,
        open: (url) => openVoskModel(new Model(url, -1)),
        log: (text) => diagLog.add('app', text),
      },
      onProgress,
    );
    if (this.released) {
      stopVoskModel(model);
      return;
    }
    this.model = model;
    const rec = new model.KaldiRecognizer(TARGET_RATE);
    rec.on('partialresult', (m) => {
      const partial = (m as { result: { partial: string } }).result.partial;
      if (partial && this.listening) this.onPartial?.([...this.segments, partial].join(' '));
    });
    rec.on('result', (m) => {
      if (this.rec !== rec) return;
      const text = (m as { result: { text: string } }).result.text;
      if (text) {
        this.segments.push(text);
        if (this.listening) this.onPartial?.(this.segments.join(' '));
      }
      this.finishing?.(this.segments.splice(0).join(' '));
    });
    this.rec = rec;
  }

  private async openMic(): Promise<void> {
    if (this.ctx && this.stream?.active) return;
    this.closeMic();
    const turn = this.micTurn;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    let ctx: AudioContext | null = null;
    try {
      this.checkMicTurn(turn);
      let src: MediaStreamAudioSourceNode;
      try {
        // A 16 kHz il browser converte da sé; se non può, si converte qui.
        ctx = new AudioContext({ sampleRate: TARGET_RATE });
        src = ctx.createMediaStreamSource(stream);
      } catch {
        closeContext(ctx);
        ctx = new AudioContext();
        src = ctx.createMediaStreamSource(stream);
      }
      const capture = await this.connectCapture(ctx, src);
      this.checkMicTurn(turn);
      this.ctx = ctx;
      this.stream = stream;
      this.capture = capture;
    } catch (e) {
      // Niente resta aperto: né il microfono né l'AudioContext.
      stopTracks(stream);
      closeContext(ctx);
      throw e;
    }
  }

  /** Il microfono è stato chiuso (o riaperto) mentre si apriva: chi lo stava aprendo rinuncia. */
  private checkMicTurn(turn: number): void {
    if (turn !== this.micTurn) throw new Error('microfono chiuso mentre si apriva');
  }

  /** Raccoglie l'audio di `src` e lo passa a Vosk. */
  private async connectCapture(ctx: AudioContext, src: MediaStreamAudioSourceNode): Promise<AudioWorkletNode> {
    const url = URL.createObjectURL(new Blob([CAPTURE_WORKLET], { type: 'text/javascript' }));
    try {
      await ctx.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    const capture = new AudioWorkletNode(ctx, CAPTURE, { numberOfInputs: 1, numberOfOutputs: 1 });
    // Collegato all'uscita a volume zero, così il browser lo fa lavorare.
    const mute = ctx.createGain();
    mute.gain.value = 0;
    src.connect(capture);
    capture.connect(mute);
    mute.connect(ctx.destination);
    capture.port.onmessage = (ev: MessageEvent<Float32Array>) => {
      if (!this.listening || !this.rec) return;
      const chunk = resample(ev.data, ctx.sampleRate);
      this.samples += chunk.length;
      this.rec.acceptWaveformFloat(chunk, TARGET_RATE);
    };
    return capture;
  }

  async start(onPartial: (text: string) => void): Promise<void> {
    await this.prepare();
    if (this.released) throw new Error('dettatura chiusa');
    await this.openMic();
    const turn = this.micTurn;
    await this.ctx!.resume();
    this.checkMicTurn(turn);
    this.onPartial = onPartial;
    this.segments = [];
    this.samples = 0;
    this.listening = true;
  }

  async stop(): Promise<VoiceResult> {
    if (!this.listening) return { text: '', audioMs: 0, ms: 0 };
    // Ancora un attimo di ascolto, poi l'ultimo pezzo raccolto: le ultime sillabe non si perdono.
    await new Promise((r) => setTimeout(r, 150));
    this.capture?.port.postMessage('flush');
    await new Promise((r) => setTimeout(r, 50));
    this.listening = false;
    const audioMs = durationMs(this.samples);
    const t0 = performance.now();
    // Il worker risponde in ordine: se una frase precedente è ancora in attesa, tocca prima a lei.
    const text = await (this.lastResult = this.lastResult.then(() => this.finalResult()));
    if (text instanceof Error) throw text;
    return { text, audioMs, ms: performance.now() - t0 };
  }

  /** La frase finita, o l'errore: finisce sempre, anche se il worker non risponde. */
  private finalResult(): Promise<string | Error> {
    return new Promise((resolve) => {
      const rec = this.rec;
      // Il modello è stato chiuso nel frattempo.
      if (!rec) return resolve(new Error('riconoscimento interrotto, riprova'));
      const stopTimeout = startActiveTimeout(this.resultTimeoutMs, () => {
        // Il worker non risponde: si ferma, la prossima pressione ne prepara uno nuovo.
        diagLog.add('error', `Dettatura: nessuna risposta in ${this.resultTimeoutMs / 1000} s, modello chiuso`);
        this.finishing?.(new Error('il riconoscimento non risponde, riprova'));
        this.closeModel(0);
      });
      this.finishing = (result) => {
        stopTimeout();
        this.finishing = null;
        resolve(result);
      };
      rec.retrieveFinalResult();
    });
  }

  closeMic(): void {
    this.micTurn++;
    this.listening = false;
    stopTracks(this.stream);
    closeContext(this.ctx);
    this.stream = null;
    this.ctx = null;
    this.capture = null;
  }

  /** Ferma il worker di Vosk: è lì che sta il modello (circa 530 MB). */
  private closeModel(graceMs = STOP_GRACE_MS): void {
    this.rec = null;
    if (this.model) stopVoskModel(this.model, graceMs);
    this.model = null;
    this.ready = null;
  }

  release(): void {
    this.released = true;
    this.closeMic();
    this.onPartial = null;
    this.finishing?.(new Error('dettatura chiusa'));
    this.closeModel();
    diagLog.add('app', 'Dettatura chiusa: modello tolto dalla memoria (modo leggero)');
  }
}
