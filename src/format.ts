/** Testi usati in tutta l'app: errori, codici esadecimali e numeri con la virgola. */

/** Solo il messaggio dell'errore, per i testi mostrati all'utente. */
export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Nome e messaggio originali di un errore qualsiasi, per la diagnostica. */
export function describeError(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const name = 'name' in err ? String((err as { name: unknown }).name) : 'Error';
    return `${name}: ${String(err.message)}`;
  }
  return String(err);
}

/** Codice esadecimale con almeno `digits` cifre: `0x0922`. Con 0 non aggiunge zeri davanti: `0x922`. */
export function hexCode(n: number, digits = 4): string {
  return `0x${n.toString(16).padStart(digits, '0')}`;
}

/** Numero con la virgola; senza `digits` tutte le cifre che ha. */
export function decimal(n: number, digits?: number): string {
  return (digits === undefined ? String(n) : n.toFixed(digits)).replace('.', ',');
}
