/**
 * Il motore della dettatura non lascia niente aperto né attese senza fine, nemmeno quando
 * qualcosa va storto. Ogni prova si ripete 3 volte (regola «Niente che si accumula» di CLAUDE.md).
 * Microfono e worker di Vosk sono finti, AudioContext e AudioWorklet quelli veri.
 * Vedi docs/2026-12-27-manutenibilita.md (punto 1).
 */
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { createApp, defineComponent } from 'vue';
import * as engineModule from '@/voice/engine';
import { useDictation } from '@/voice/useDictation';
import { VoskVoice } from '@/voice/vosk-engine';
import type * as voskSource from '@/voice/vosk-source';

const worker = vi.hoisted(() => ({
  /** Non risponde più. */
  mute: false,
  /** Tempo per ogni risposta (telefono lento). */
  delayMs: 0,
  /** Frasi da «riconoscere», una per richiesta. */
  phrases: [] as string[],
  opened: 0,
  /** Chiusure: con quanto tempo lasciato al worker. */
  stopped: [] as (number | undefined)[],
}));

vi.mock('@/voice/vosk-source', async (original) => {
  /** Come il worker vero, risponde alle richieste in ordine. */
  class Recognizer {
    private onResult: (m: unknown) => void = () => {};
    private queue: Promise<unknown> = Promise.resolve();
    on(event: string, cb: (m: unknown) => void) {
      if (event === 'result') this.onResult = cb;
    }
    acceptWaveformFloat() {}
    retrieveFinalResult() {
      if (worker.mute) return;
      const text = worker.phrases.shift() ?? 'venti';
      this.queue = this.queue
        .then(() => new Promise((r) => setTimeout(r, worker.delayMs)))
        .then(() => this.onResult({ result: { text } }));
    }
  }
  return {
    ...(await original<typeof voskSource>()),
    openVoskModelSource: async () => {
      worker.opened++;
      return { model: { KaldiRecognizer: Recognizer }, path: 'cache' };
    },
    stopVoskModel: (_model: unknown, graceMs?: number) => worker.stopped.push(graceMs),
  };
});

let sources: AudioContext[] = [];
let streams: MediaStream[] = [];
let contexts: AudioContext[] = [];

/** Un microfono finto, con una traccia che si può controllare. */
function fakeMic(): MediaStream {
  const ctx = new RealAudioContext();
  sources.push(ctx);
  const { stream } = ctx.createMediaStreamDestination();
  streams.push(stream);
  return stream;
}

let getUserMedia: MockInstance<MediaDevices['getUserMedia']>;
const RealAudioContext = window.AudioContext;
const micsOpen = () => streams.filter((s) => s.active).length;
const contextsOpen = () => contexts.filter((c) => c.state !== 'closed').length;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeEach(() => {
  Object.assign(worker, { mute: false, delayMs: 0, phrases: [], opened: 0, stopped: [] });
  // Conta gli AudioContext aperti dall'app.
  window.AudioContext = class extends RealAudioContext {
    constructor(options?: AudioContextOptions) {
      super(options);
      contexts.push(this);
    }
  };
  // Senza un tocco vero il browser dei test non farebbe partire l'audio.
  vi.spyOn(RealAudioContext.prototype, 'resume').mockResolvedValue();
  getUserMedia = vi.spyOn(navigator.mediaDevices, 'getUserMedia');
  getUserMedia.mockImplementation(async () => fakeMic());
});

afterEach(async () => {
  vi.restoreAllMocks();
  window.AudioContext = RealAudioContext;
  await Promise.all([...sources, ...contexts].filter((c) => c.state !== 'closed').map((c) => c.close()));
  sources = [];
  streams = [];
  contexts = [];
});

describe('motore della dettatura', () => {
  it('uso normale: la frase arriva, e chiudendo non resta aperto niente', async () => {
    const voice = new VoskVoice();
    for (let i = 0; i < 3; i++) {
      await voice.start(() => {});
      expect(micsOpen()).toBe(1);
      expect((await voice.stop()).text).toBe('venti');
      voice.closeMic();
      await pause(20);
      expect([micsOpen(), contextsOpen()]).toEqual([0, 0]);
    }
    expect(worker.opened).toBe(1);
  });

  it('la preparazione dell’audio fallisce: microfono e AudioContext si chiudono', async () => {
    vi.spyOn(AudioWorklet.prototype, 'addModule').mockRejectedValue(new Error('niente worklet'));
    const voice = new VoskVoice();
    for (let i = 0; i < 3; i++) {
      await expect(voice.start(() => {})).rejects.toThrow('niente worklet');
      await pause(20);
      expect([micsOpen(), contextsOpen()]).toEqual([0, 0]);
    }
  });

  it('il primo AudioContext non accetta il microfono: si chiude, si usa il secondo', async () => {
    const spy = vi.spyOn(RealAudioContext.prototype, 'createMediaStreamSource');
    const voice = new VoskVoice();
    for (let i = 0; i < 3; i++) {
      spy.mockImplementationOnce(() => {
        throw new DOMException('frequenza diversa', 'NotSupportedError');
      });
      await voice.start(() => {});
      await pause(20);
      expect([micsOpen(), contextsOpen()]).toEqual([1, 1]);
      voice.closeMic();
      await pause(20);
      expect([micsOpen(), contextsOpen()]).toEqual([0, 0]);
    }
  });

  it('chiuso mentre si chiede il permesso: il microfono arrivato dopo si spegne', async () => {
    const voice = new VoskVoice();
    for (let i = 0; i < 3; i++) {
      let allow!: (s: MediaStream) => void;
      getUserMedia.mockReturnValueOnce(new Promise((r) => (allow = r)));
      const started = voice.start(() => {});
      await pause(20);
      voice.closeMic();
      allow(fakeMic());
      await expect(started).rejects.toThrow('microfono chiuso');
      await pause(20);
      expect([micsOpen(), contextsOpen()]).toEqual([0, 0]);
    }
    // E dopo funziona ancora.
    await voice.start(() => {});
    expect((await voice.stop()).text).toBe('venti');
    voice.closeMic();
  });

  it('il worker non risponde: errore dopo il tempo massimo, poi se ne prepara uno nuovo', async () => {
    const voice = new VoskVoice(50);
    for (let i = 1; i <= 3; i++) {
      worker.mute = true;
      await voice.start(() => {});
      await expect(voice.stop()).rejects.toThrow('non risponde');
      // Subito (0): un worker bloccato non leggerebbe la richiesta di chiudersi.
      expect(worker.stopped).toEqual(Array(i).fill(0));
      worker.mute = false;
    }
    await voice.start(() => {});
    expect((await voice.stop()).text).toBe('venti');
    expect(worker.opened - worker.stopped.length).toBe(1);
    voice.closeMic();
  });

  it('telefono lento, frase nuova prima della risposta alla precedente: ognuna ha il suo testo', async () => {
    Object.assign(worker, { delayMs: 400, phrases: ['uno', 'due', 'tre'] });
    const voice = new VoskVoice();
    const texts: Promise<string>[] = [];
    for (let i = 0; i < 3; i++) {
      await voice.start(() => {});
      texts.push(voice.stop().then((r) => r.text));
      await pause(230);
    }
    expect(await Promise.all(texts)).toEqual(['uno', 'due', 'tre']);
    voice.closeMic();
  });

  it('il worker si blocca e intanto si detta ancora: errore chiaro, poi si riparte', async () => {
    worker.mute = true;
    const voice = new VoskVoice(300);
    await voice.start(() => {});
    const first = expect(voice.stop()).rejects.toThrow('non risponde');
    await pause(250);
    await voice.start(() => {});
    await pause(400); // il tempo della prima frase scade mentre si ascolta la seconda
    await expect(voice.stop()).rejects.toThrow('riconoscimento interrotto');
    await first;
    worker.mute = false;
    await voice.start(() => {});
    expect((await voice.stop()).text).toBe('venti');
    expect(worker.opened - worker.stopped.length).toBe(1);
    voice.closeMic();
  });

  it('modello chiuso subito dopo aver lasciato il pulsante: errore chiaro, nessun timer dimenticato', async () => {
    const voice = new VoskVoice(100);
    await voice.start(() => {});
    const stopped = expect(voice.stop()).rejects.toThrow('riconoscimento interrotto');
    await pause(50);
    voice.release();
    await stopped;
    await pause(200);
    expect(worker.stopped).toHaveLength(1);
  });

  it('modo leggero acceso durante il riconoscimento: l’attesa finisce', async () => {
    worker.mute = true;
    const voice = new VoskVoice();
    await voice.start(() => {});
    const stopped = expect(voice.stop()).rejects.toThrow('dettatura chiusa');
    await pause(300);
    voice.release();
    await stopped;
    expect([micsOpen(), worker.opened - worker.stopped.length]).toEqual([0, 0]);
  });
});

describe('pannello chiuso con il pulsante ancora premuto', () => {
  it('durante la preparazione del modello: il microfono non si apre', async () => {
    const start = vi.fn();
    let prepared!: () => void;
    const engine: engineModule.VoiceEngine = {
      prepare: () => new Promise((r) => (prepared = r)),
      start,
      stop: async () => ({ text: '', audioMs: 0, ms: 0 }),
      closeMic: () => {},
      release: () => {},
    };
    vi.spyOn(caches, 'open').mockResolvedValue({ match: async () => new Response('modello') } as unknown as Cache);
    const real = await engineModule.voiceEngine();
    Object.assign(real, engine);
    for (let i = 0; i < 3; i++) {
      let api!: ReturnType<typeof useDictation>;
      const app = createApp(
        defineComponent({
          setup() {
            api = useDictation(() => {});
            return () => null;
          },
        }),
      );
      app.mount(document.createElement('div'));
      const pressed = api.press();
      while (api.state.value !== 'preparing') await pause(5);
      app.unmount();
      prepared();
      await pressed;
    }
    expect(start).not.toHaveBeenCalled();
  });
});
