import { describe, expect, it } from 'vitest';
import { decimal, describeError, errorMessage, hexCode } from '@/format';

describe('testi comuni', () => {
  it('errori: solo il messaggio, oppure nome e messaggio', () => {
    const err = new TypeError('non va');
    expect([errorMessage(err), describeError(err)]).toEqual(['non va', 'TypeError: non va']);
    const dom = new DOMException('negato', 'SecurityError');
    expect([errorMessage(dom), describeError(dom)]).toEqual(['negato', 'SecurityError: negato']);
    expect([errorMessage('testo'), describeError('testo')]).toEqual(['testo', 'testo']);
    expect(describeError({ message: 'senza nome' })).toBe('Error: senza nome');
    expect([describeError(null), describeError(undefined)]).toEqual(['null', 'undefined']);
  });

  it('codici esadecimali con o senza zeri davanti', () => {
    expect([hexCode(0x0922), hexCode(0x0922, 0), hexCode(7, 2), hexCode(0xcab6)]).toEqual([
      '0x0922',
      '0x922',
      '0x07',
      '0xcab6',
    ]);
  });

  it('numeri con la virgola', () => {
    expect([decimal(25.4), decimal(54), decimal(54, 1), decimal(1.25, 1)]).toEqual(['25,4', '54', '54,0', '1,3']);
  });
});
