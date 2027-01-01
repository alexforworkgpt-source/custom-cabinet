import { describe, expect, it } from 'vitest';
import {
  formatRubles,
  parseThresholdRows,
  raffleBannerDismissKey,
  rublesToKopeks,
  ticketStatusKey,
  toZonedInput,
} from './raffle';

describe('суммы порогов', () => {
  it('рубли из поля ввода превращаются в копейки', () => {
    expect(rublesToKopeks('500')).toBe(50000);
    expect(rublesToKopeks('1 000,50')).toBe(100050);
    expect(rublesToKopeks('0')).toBeNull();
    expect(rublesToKopeks('abc')).toBeNull();
    expect(rublesToKopeks('1.234')).toBeNull();
  });

  it('знак рубля приклеен неразрывным пробелом', () => {
    expect(formatRubles(100000)).toMatch(/^1\s000\u00A0₽$/);
  });

  it('проверяет строки и сортирует пороги по сумме', () => {
    const { items, errors } = parseThresholdRows([
      { key: 'a', amount: '1000', tickets: '5' },
      { key: 'b', amount: '500', tickets: '2' },
      { key: 'c', amount: '500', tickets: '3' },
      { key: 'd', amount: '', tickets: '1' },
      { key: 'e', amount: '2000', tickets: '20000' },
    ]);
    expect(items).toEqual([
      { min_amount_kopeks: 50000, tickets: 2 },
      { min_amount_kopeks: 100000, tickets: 5 },
    ]);
    expect(errors).toEqual({ c: 'duplicate', d: 'invalid', e: 'too_many' });
  });
});

describe('даты в TZ розыгрыша', () => {
  it('UTC с сервера показывается в поясе розыгрыша', () => {
    expect(toZonedInput('2027-01-01T18:00:00Z', 'Europe/Moscow')).toBe('2027-01-01T21:00');
    expect(toZonedInput(null, 'Europe/Moscow')).toBe('');
  });
});

describe('ключи статусов билетов', () => {
  it('неизвестный статус не превращается в сырой ключ', () => {
    expect(ticketStatusKey('won')).toBe('raffle.ticketStatus.won');
    expect(ticketStatusKey('weird')).toBe('raffle.ticketStatus.unknown');
  });
});

describe('баннер на главной', () => {
  it('ключ скрытия различает статус розыгрыша', () => {
    expect(raffleBannerDismissKey(3, 'active')).toBe('3:active');
    expect(raffleBannerDismissKey(3, 'frozen')).not.toBe(raffleBannerDismissKey(3, 'active'));
  });
});
