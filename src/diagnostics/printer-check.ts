/**
 * Prova completa della LabelWriter 550 collegata, con soli comandi di lettura
 * (`ESC V`, `ESC A`, `ESC U`) e un controllo del lavoro di stampa che non viene
 * inviato. Logica pura: riceve la porta della stampante e il contesto dell'app.
 */
import {
  EDGE_SAFETY_DOTS,
  computeGeometry,
  documentGeometry,
  type HeadSpec,
  type LabelGeometry,
} from '@/model/geometry';
import type { LabelDocument, MediaFormat } from '@/model/types';
import { dotsToMm } from '@/model/units';
import {
  LW550_PRODUCT_ID,
  LW550_TURBO_PRODUCT_ID,
  LW550_VENDOR_ID,
  findMediaBySku,
  sameMediaSize,
} from '@/printer/media';
import { decimal, describeError, hexCode } from '@/format';
import { buildJob } from '@/printer/print-flow';
import type {
  Density,
  DetailRow,
  EngineVersionInfo,
  MediaReadResult,
  PrinterInfo,
  PrinterProbe,
  ProbeResult,
  RawStatusInfo,
  UsbDeviceSummary,
} from '@/printer/types';
import { endpointText } from '@/printer/usb-diagnostics';
import type { PreparedLabel } from '@/render/export';
import { checkJob, type CheckState } from './job-check';
import { toHex } from './hex';

export type CheckStepState = 'ok' | 'warn' | 'fail' | 'info' | 'skip';

export interface CheckStep {
  id: 'app' | 'device' | 'version' | 'status' | 'media' | 'geometry' | 'job' | 'settings';
  title: string;
  state: CheckStepState;
  message: string;
  ms?: number;
  details: DetailRow[];
}

export interface Problem {
  severity: 'grave' | 'avviso';
  message: string;
}

export interface PrinterCheckReport {
  at: Date;
  steps: CheckStep[];
  problems: Problem[];
  summary: string;
  /** Ultima lettura del rotolo riuscita, se c'è. */
  media?: MediaReadResult;
}

export interface CheckContext {
  app: { version: string; commit: string; builtAt: string };
  env: { userAgent: string; secureContext: boolean; webUsb: boolean; screen: string };
  info: PrinterInfo | null;
  doc: LabelDocument;
  head: HeadSpec;
  settings: { density: Density; copies: number };
  /** Rendering dell'etichetta a 300 dpi; assente = controllo del lavoro saltato. */
  prepare?: (doc: LabelDocument) => Promise<PreparedLabel>;
  /** Un testo con adattamento automatico non entra nel suo riquadro. */
  overflow?: boolean;
  /** Ripetizioni di stato e rotolo (predefinito 3). */
  repeats?: number;
  pauseMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

export const DENSITY_NAMES: Record<Density, string> = {
  light: 'chiara',
  medium: 'media',
  normal: 'normale',
  high: 'scura',
};

const PRINT_STATUS: Record<number, string> = {
  0: 'inattiva',
  1: 'in stampa',
  2: 'errore',
  5: 'lock tenuto da un altro host',
};

const mm = (dots: number) => `${decimal(dotsToMm(dots), 1)} mm`;

export function formatSize(media: MediaFormat): string {
  return media.lengthMm === undefined
    ? `${decimal(media.widthMm)} mm continuo`
    : `${decimal(media.widthMm)}×${decimal(media.lengthMm)} mm`;
}

export function geometryRows(prefix: string, g: LabelGeometry): DetailRow[] {
  return [
    {
      label: `${prefix}: etichetta`,
      value: `${g.label.width}×${g.label.height} punti (${mm(g.label.width)} × ${mm(g.label.height)})`,
    },
    {
      label: `${prefix}: area stampabile`,
      value: `x ${g.printable.x}, y ${g.printable.y}, ${g.printable.width}×${g.printable.height} punti`,
    },
    {
      label: `${prefix}: zone non stampabili`,
      value: g.deadZones.length
        ? g.deadZones.map((z) => `${z.width}×${z.height} punti a x ${z.x}, y ${z.y}`).join('; ')
        : 'nessuna',
    },
    {
      label: `${prefix}: area consigliata (margine di sicurezza ${EDGE_SAFETY_DOTS} punti sui bordi lunghi)`,
      value: `x ${g.safe.x}, y ${g.safe.y}, ${g.safe.width}×${g.safe.height} punti`,
    },
    { label: `${prefix}: rotazione verso la testina`, value: `${g.wireRotation}°` },
    { label: `${prefix}: punti attraverso / lungo`, value: `${g.crossDots} / ${g.feedDots}` },
  ];
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Annota un problema trovato da un controllo. */
type AddProblem = (severity: Problem['severity'], message: string) => void;
/** Esegue una lettura più volte, con una pausa fra una e l'altra. */
type Repeat = <T>(read: () => Promise<T>) => Promise<T[]>;

/** Esegue gli 8 controlli nell'ordine del rapporto. */
export async function runPrinterCheck(
  probe: PrinterProbe,
  ctx: CheckContext,
  onProgress?: (steps: readonly CheckStep[]) => void,
): Promise<PrinterCheckReport> {
  const steps: CheckStep[] = [];
  const problems: Problem[] = [];
  const add = (step: CheckStep) => {
    steps.push(step);
    onProgress?.(steps);
  };
  const problem: AddProblem = (severity, message) => problems.push({ severity, message });
  const { repeats = 3, pauseMs = 500, sleep = defaultSleep } = ctx;
  const repeat: Repeat = async (read) => {
    const results = [];
    for (let i = 0; i < repeats; i++) {
      if (i > 0) await sleep(pauseMs);
      results.push(await read());
    }
    return results;
  };

  add(checkApp(ctx));
  const dev = probe.device();
  add(checkDevice(dev, problem));
  add(checkVersion(await probe.version(), dev, problem));
  add(checkStatus(await repeat(() => probe.status()), problem));
  const { step, media } = checkMedia(await repeat(() => timedMedia(probe)), ctx.doc.media, problem);
  add(step);
  add(checkGeometry(ctx, media));
  add(await checkPrintJob(ctx, problem));
  add(checkSettings(ctx));

  problems.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'grave' ? -1 : 1));
  const report: PrinterCheckReport = { at: new Date(), steps, problems, summary: summaryOf(problems) };
  if (media) report.media = media;
  return report;
}

function summaryOf(problems: readonly Problem[]): string {
  if (problems.length === 0) return 'Nessun problema trovato nelle prove di lettura. Prova ora la stampa di prova.';
  const graves = problems.filter((p) => p.severity === 'grave').length;
  return graves > 0
    ? `${graves} problema/i grave/i e ${problems.length - graves} avviso/i.`
    : `${problems.length} avviso/i, nessun problema grave.`;
}

/** 1. Browser e app. */
function checkApp({ app, env }: CheckContext): CheckStep {
  return {
    id: 'app',
    title: 'Browser e app',
    state: env.secureContext && env.webUsb ? 'ok' : 'fail',
    message: `App ${app.version} (${app.commit}${app.builtAt ? `, ${app.builtAt}` : ''})`,
    details: [
      { label: 'Browser', value: env.userAgent },
      { label: 'Pagina sicura', value: env.secureContext ? 'sì' : 'no' },
      { label: 'WebUSB', value: env.webUsb ? 'presente' : 'assente' },
      { label: 'Schermo', value: env.screen },
    ],
  };
}

/** 2. Dispositivo USB collegato. */
function checkDevice(dev: UsbDeviceSummary | null, problem: AddProblem): CheckStep {
  const base = { id: 'device', title: 'Dispositivo USB' } as const;
  if (!dev) return { ...base, state: 'info', message: 'Descrittori USB non disponibili.', details: [] };

  const details: DetailRow[] = [
    { label: 'Nome', value: `${dev.manufacturerName} – ${dev.productName}` },
    { label: 'ID', value: `${hexCode(dev.vendorId)}:${hexCode(dev.productId)}` },
    { label: 'USB / versione dispositivo', value: `${dev.usbVersion} / ${dev.deviceVersion}` },
  ];
  if (dev.serialTail) details.push({ label: 'Serie', value: dev.serialTail });
  for (const i of dev.interfaces) {
    details.push({
      label: `Interfaccia ${i.number}`,
      value: `${i.className}${i.claimed ? ' (in uso dall’app)' : ''} · ${i.endpoints.map(endpointText).join(', ') || 'nessun endpoint'}`,
    });
  }

  const turbo = dev.productId === LW550_TURBO_PRODUCT_ID;
  const known = dev.vendorId === LW550_VENDOR_ID && (dev.productId === LW550_PRODUCT_ID || turbo);
  if (!known) problem('grave', 'Il dispositivo collegato non è una LabelWriter 550.');
  if (turbo) problem('avviso', 'LabelWriter 550 Turbo: modello non verificato con questa app.');
  if (!known) return { ...base, state: 'fail', message: 'Modello non riconosciuto', details };
  return turbo
    ? { ...base, state: 'warn', message: 'LabelWriter 550 Turbo (non verificata)', details }
    : { ...base, state: 'ok', message: 'LabelWriter 550', details };
}

/** 3. Versione (ESC V). */
function checkVersion(
  version: ProbeResult<EngineVersionInfo>,
  dev: UsbDeviceSummary | null,
  problem: AddProblem,
): CheckStep {
  const details: DetailRow[] = [];
  let state: CheckStepState = version.ok ? 'ok' : 'fail';
  let message = 'Versione non letta.';
  if (version.value) {
    const v = version.value;
    details.push(
      { label: 'Hardware', value: v.hardware || '–' },
      { label: 'Firmware', value: `${v.firmware} (${v.firmwareKind})` },
      { label: 'Data del firmware', value: v.firmwareDate || '–' },
      { label: 'Codice prodotto interno', value: hexCode(v.pid) },
    );
    message = `Firmware ${v.firmware}, hardware ${v.hardware || '–'}`;
    if (v.firmwareKind === 'bootloader') {
      state = 'fail';
      problem('grave', 'La stampante è in modalità bootloader (aggiornamento firmware): non può stampare.');
    }
    if (dev && v.pid !== 0 && v.pid !== dev.productId) {
      state = 'warn';
      details.push({
        label: 'Attenzione',
        value: `codice interno ${hexCode(v.pid)} diverso dal codice USB ${hexCode(dev.productId)}`,
      });
    }
  } else {
    problem('avviso', 'La stampante non ha risposto alla richiesta della versione (ESC V).');
  }
  if (version.error) details.push({ label: 'Errore', value: version.error });
  if (version.bytes) details.push({ label: 'Byte ricevuti', value: toHex(version.bytes) });
  return { id: 'version', title: 'Versione della stampante (ESC V)', state, message, ms: version.ms, details };
}

/** Una lettura dello stato, su una riga. */
function statusReadText(r: ProbeResult<RawStatusInfo>): string {
  if (!r.ok) return `${r.ms} ms · errore: ${r.error ?? '?'}`;
  const code = r.value?.printStatus;
  const print = code !== undefined ? `stato ${code} (${PRINT_STATUS[code] ?? '?'})` : '';
  return `${r.ms} ms · ${print} · ${r.bytes ? toHex(r.bytes) : 'byte non disponibili'}`;
}

/** 4. Stato (ESC A), letto più volte. */
function checkStatus(reads: ProbeResult<RawStatusInfo>[], problem: AddProblem): CheckStep {
  const ok = reads.filter((r) => r.ok);
  const details: DetailRow[] = reads.map((r, i) => ({ label: `Lettura ${i + 1}`, value: statusReadText(r) }));
  const last = ok.at(-1)?.value;
  let state: CheckStepState = ok.length === reads.length ? 'ok' : ok.length === 0 ? 'fail' : 'warn';
  let message: string;
  if (!last) {
    message = 'Nessuna risposta allo stato.';
    problem(
      'grave',
      `La stampante non risponde alla richiesta di stato (${reads.length} tentativi su ${reads.length}).`,
    );
  } else {
    const s = last.status;
    message = `${s.ready ? 'Pronta' : 'Non pronta'}, rotolo ${s.mediaLoaded ? 'presente' : 'assente'}${s.problems.length ? `, ${s.problems.map((p) => p.title).join(', ')}` : ''}`;
    details.push(
      { label: 'Pronta', value: s.ready ? 'sì' : 'no' },
      { label: 'Rotolo presente', value: s.mediaLoaded ? 'sì' : 'no' },
    );
    for (const p of s.problems) {
      details.push({
        label: p.warning ? 'Avviso' : 'Problema',
        value: `${p.title}${p.detail ? ` (${p.detail})` : ''}`,
      });
      problem(p.warning ? 'avviso' : 'grave', `Stato della stampante: ${p.title}.`);
    }
    for (const d of s.details) details.push({ label: `Libreria: ${d.label}`, value: d.value });
    if (last.printStatus === 5)
      problem('grave', 'Il lock di stampa è tenuto da un altro host (un altro programma o dispositivo).');
    if (ok.length < reads.length)
      problem('avviso', `Stato instabile: ${reads.length - ok.length} letture su ${reads.length} fallite.`);
    const slow = ok.filter((r) => r.ms > 1000).length;
    if (slow > 0) {
      if (state === 'ok') state = 'warn';
      problem('avviso', `Stato lento: ${slow} risposte oltre 1 secondo.`);
    }
    const distinct = new Set(ok.map((r) => (r.bytes ? toHex(r.bytes) : ''))).size;
    if (distinct > 1) details.push({ label: 'Differenze', value: `${distinct} risposte diverse tra le letture` });
  }
  return {
    id: 'status',
    title: `Stato (ESC A) × ${reads.length}`,
    state,
    message,
    ms: Math.round(reads.reduce((s, r) => s + r.ms, 0) / reads.length),
    details,
  };
}

type MediaReadOk = Extract<MediaReadResult, { ok: true }>;
interface TimedMediaRead {
  result: MediaReadResult;
  ms: number;
}

/** Una lettura del rotolo con la sua durata; un errore lanciato diventa una lettura fallita. */
async function timedMedia(probe: PrinterProbe): Promise<TimedMediaRead> {
  const start = performance.now();
  let result: MediaReadResult;
  try {
    result = await probe.media();
  } catch (err) {
    result = {
      ok: false,
      reason: 'error',
      message: 'Errore durante la lettura del rotolo.',
      detail: describeError(err),
      attempts: 1,
    };
  }
  return { result, ms: Math.round(performance.now() - start) };
}

/** 5. Rotolo (ESC U), letto più volte. Restituisce anche la prima lettura riuscita (o la prima). */
function checkMedia(
  timed: TimedMediaRead[],
  chosen: MediaFormat,
  problem: AddProblem,
): { step: CheckStep; media: MediaReadResult | undefined } {
  const reads = timed.map((t) => t.result);
  const okReads = reads.filter((r): r is MediaReadOk => r.ok);
  const details: DetailRow[] = timed.map(({ result: r, ms }, i) => ({
    label: `Lettura ${i + 1}`,
    value: `${ms} ms · ${r.ok ? `ok, codice ${r.detected.sku || '–'}` : `${r.reason}: ${r.detail}`}${r.bytes ? ` · ${r.bytes.length} byte` : ''}`,
  }));
  for (const [i, r] of reads.entries()) {
    if (r.bytes) details.push({ label: `Byte lettura ${i + 1}`, value: toHex(r.bytes) });
  }

  const step = { id: 'media', title: `Rotolo (ESC U) × ${reads.length}` } as const;
  const first = okReads[0];
  if (!first) {
    const failed = reads[0] as Exclude<MediaReadResult, MediaReadOk> | undefined;
    problem('grave', `Rotolo non letto (${reads.length} tentativi su ${reads.length}): ${failed?.message ?? '?'}`);
    return {
      step: { ...step, state: 'fail', message: failed ? failed.message : 'Rotolo non letto.', details },
      media: failed,
    };
  }

  const d = first.detected;
  for (const f of first.fields) details.push({ label: `Tag: ${f.label}`, value: f.value });
  const entry = d.sku ? findMediaBySku(d.sku) : undefined;
  if (entry) {
    details.push({ label: 'Catalogo', value: entry.name });
  } else {
    details.push({
      label: 'Catalogo',
      value: `codice «${d.sku || '(vuoto)'}» non nel catalogo: uso le misure del tag (${formatSize(d.media)})`,
    });
    problem(
      'avviso',
      `Codice del rotolo «${d.sku || '(vuoto)'}» non nel catalogo dell’app: verranno usate le misure lette dal tag.`,
    );
  }
  const failures = reads.length - okReads.length;
  if (failures > 0) problem('avviso', `Lettura del rotolo instabile: ${failures} letture su ${reads.length} fallite.`);
  const sizes = new Set(okReads.map((r) => formatSize(r.detected.media))).size;
  if (sizes > 1) problem('avviso', 'Letture del rotolo diverse tra loro.');
  if (!sameMediaSize(d.media, chosen)) {
    problem('avviso', `Il formato scelto (${formatSize(chosen)}) è diverso dal rotolo (${formatSize(d.media)}).`);
  }
  return {
    step: {
      ...step,
      state: failures === 0 ? 'ok' : 'warn',
      message: `${d.media.name} (codice ${d.sku || '–'})`,
      details,
    },
    media: first,
  };
}

/** 6. Formato e geometria, anche del rotolo letto. */
function checkGeometry({ doc, head }: CheckContext, media: MediaReadResult | undefined): CheckStep {
  const g = documentGeometry(doc, head);
  const details: DetailRow[] = [
    { label: 'Formato scelto', value: `${doc.media.name} (${doc.media.id}), ${formatSize(doc.media)}` },
    { label: 'Verso del contenuto', value: doc.direction === 'along' ? 'lungo il rotolo' : 'attraverso il rotolo' },
    ...geometryRows('Scelto', g),
    {
      label: 'Testina',
      value: `${head.headDots} punti a ${head.dpi} dpi, zona iniziale ${head.leadingDots}, finale ${head.trailingDots}`,
    },
  ];
  let state: CheckStepState = 'ok';
  if (media?.ok) {
    const roll = media.detected.media;
    details.push(
      { label: 'Formato del rotolo', value: `${roll.name}, ${formatSize(roll)}` },
      ...geometryRows('Rotolo', computeGeometry(roll, doc.direction, doc.continuousLengthMm, head)),
    );
    if (!sameMediaSize(roll, doc.media)) state = 'warn';
  }
  return {
    id: 'geometry',
    title: 'Formato e geometria',
    state,
    message: `${formatSize(doc.media)}, ${g.crossDots}×${g.feedDots} punti`,
    details,
  };
}

const ROW_MARKS = { ok: '✓', warn: '!', fail: '✗' } as const;

/** 7. Lavoro di stampa: preparato e controllato, senza inviarlo. */
async function checkPrintJob(ctx: CheckContext, problem: AddProblem): Promise<CheckStep> {
  const base = { id: 'job', title: 'Lavoro di stampa (non inviato)' } as const;
  if (!ctx.prepare) return { ...base, state: 'skip', message: 'Non eseguito.', details: [] };

  const start = performance.now();
  try {
    const prepared = await ctx.prepare(ctx.doc);
    const job = buildJob(ctx.doc, prepared, { copies: 1, density: ctx.settings.density });
    const { rows, stats } = checkJob(job, prepared.geometry, ctx.head, ctx.doc);
    if (ctx.overflow) {
      rows.push({
        state: 'warn',
        message: 'Un testo non entra nel suo riquadro ed è stampato alla dimensione minima.',
      });
    }
    const has = (state: CheckState) => rows.some((r) => r.state === state);
    const state = has('fail') ? 'fail' : has('warn') ? 'warn' : 'ok';
    const empty = ctx.doc.elements.length === 0;
    for (const r of rows) {
      // Un'etichetta ancora vuota non è un problema della stampante.
      if (r.state === 'ok' || (empty && r.state === 'warn')) continue;
      problem(r.state === 'fail' ? 'grave' : 'avviso', `Lavoro di stampa: ${r.message}`);
    }
    if (empty) rows.push({ state: 'ok', message: 'Etichetta ancora vuota: controllati formato e codifica.' });
    return {
      ...base,
      state,
      message: `${stats.widthDots}×${stats.lines} punti, ${stats.blackDots} neri${stats.encodedBytes ? `, ${stats.encodedBytes} byte per copia` : ''}`,
      ms: Math.round(performance.now() - start),
      details: rows.map((r) => ({ label: ROW_MARKS[r.state], value: r.message })),
    };
  } catch (err) {
    const text = describeError(err);
    problem('grave', `Preparazione del lavoro di stampa non riuscita: ${text}`);
    return {
      ...base,
      state: 'fail',
      message: 'Preparazione non riuscita.',
      details: [{ label: 'Errore', value: text }],
    };
  }
}

/** 8. Impostazioni di stampa. */
function checkSettings({ settings, doc, info }: CheckContext): CheckStep {
  const details: DetailRow[] = [
    { label: 'Elementi sull’etichetta', value: String(doc.elements.length) },
    { label: 'Lunghezza continua', value: `${doc.continuousLengthMm} mm` },
  ];
  if (info) {
    const verified = info.verified ? '' : ', non verificato';
    details.push({ label: 'Modello (libreria)', value: `${info.model} (${info.key})${verified}` });
  }
  return {
    id: 'settings',
    title: 'Impostazioni',
    state: 'info',
    message: `Densità ${DENSITY_NAMES[settings.density]}, copie ${settings.copies}`,
    details,
  };
}
