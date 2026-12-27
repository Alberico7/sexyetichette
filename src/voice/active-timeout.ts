/**
 * Tempo massimo che conta solo mentre la pagina lavora. Quando Android sospende l'app, al
 * ritorno un `setTimeout` è già scaduto e scatterebbe prima dei dati rimasti in attesa: in quel
 * caso, e finché la pagina è nascosta, il conto riparte. Vedi docs/2026-12-27-manutenibilita.md.
 *
 * Restituisce la funzione che annulla l'attesa.
 */
export function startActiveTimeout(ms: number, onExpire: () => void): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const arm = () => {
    const armedAt = Date.now();
    timer = setTimeout(() => {
      const suspended = Date.now() - armedAt > ms * 1.5 + 1000;
      if (suspended || document.hidden) arm();
      else onExpire();
    }, ms);
  };
  arm();
  return () => clearTimeout(timer);
}
