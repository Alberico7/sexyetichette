import { defaultDirection } from './geometry';
import {
  DOCUMENT_FORMAT,
  DOCUMENT_VERSION,
  type LabelDocument,
  type MediaFormat,
  type BarcodeElement,
  type TextElement,
} from './types';
import { DEFAULT_FONT } from './fonts';
import { dotsToMm } from './units';

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export const DEFAULT_CONTINUOUS_LENGTH_MM = 50;
/** Il testo nuovo nasce in grassetto: il carattere ISO ha un tratto sottile. Vedi docs/2026-11-08-grassetto-predefinito.md. */
export const DEFAULT_BOLD = true;

export function createDocument(media: MediaFormat, name = 'Nuova etichetta'): LabelDocument {
  const now = new Date().toISOString();
  return {
    format: DOCUMENT_FORMAT,
    version: DOCUMENT_VERSION,
    id: newId(),
    name,
    media: { ...media },
    direction: defaultDirection(media),
    continuousLengthMm: DEFAULT_CONTINUOUS_LENGTH_MM,
    elements: [],
    created: now,
    modified: now,
  };
}

/** Area utile in mm (verso di lettura), usata per posizionare i nuovi elementi. */
export interface AreaMm {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function areaFromDots(rect: { x: number; y: number; width: number; height: number }): AreaMm {
  return {
    x: dotsToMm(rect.x),
    y: dotsToMm(rect.y),
    width: dotsToMm(rect.width),
    height: dotsToMm(rect.height),
  };
}

export function createTextElement(area: AreaMm, text = 'Testo'): TextElement {
  const margin = Math.min(2, area.width / 10, area.height / 10);
  return {
    id: newId(),
    type: 'text',
    x: area.x + margin,
    y: area.y + margin,
    width: Math.max(5, area.width - margin * 2),
    height: Math.max(3, area.height - margin * 2),
    rotation: 0,
    text,
    fontFamily: DEFAULT_FONT,
    fontSizePt: 14,
    bold: DEFAULT_BOLD,
    italic: false,
    underline: false,
    align: 'center',
    verticalAlign: 'middle',
    invert: false,
    autoFit: true,
  };
}

/**
 * Nuovo codice a barre: largo quanto l'area stampabile ma al massimo 85 mm (la finestra
 * del lettore dell'officina), alto circa 6/10 dell'area, al centro.
 * Vedi docs/2026-11-24-codici-a-barre.md.
 */
export function createBarcodeElement(area: AreaMm, value = ''): BarcodeElement {
  const margin = Math.min(2, area.width / 10, area.height / 10);
  const width = Math.max(10, Math.min(85, area.width - margin * 2));
  const height = Math.max(6, Math.min(area.height - margin * 2, area.height * 0.6));
  return {
    id: newId(),
    type: 'barcode',
    x: area.x + (area.width - width) / 2,
    y: area.y + (area.height - height) / 2,
    width,
    height,
    rotation: 0,
    symbology: 'code128',
    value,
    showText: true,
  };
}

/** Copia indipendente di un'etichetta o di una sua parte. `structuredClone` non accetta gli oggetti reattivi di Vue. */
export function plainCopy<T extends LabelDocument | MediaFormat>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function touch(doc: LabelDocument): void {
  doc.modified = new Date().toISOString();
}
