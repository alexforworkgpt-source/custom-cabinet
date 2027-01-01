import { test, expect } from 'vitest';
import { accountChoiceLabels, subscriptionCopyId } from './subscriptionLabel';

test('uses only permitted IDs in a short activation response with identical dates', () => {
  const allowed = [43, 42].map((id) => ({ id, end_date: '2027-01-30' }));
  const labels = accountChoiceLabels('Standard', allowed);
  expect([...labels]).toEqual([
    [43, 'Standard · #43'],
    [42, 'Standard · #42'],
  ]);
  expect(labels.has(44)).toBe(false);
  expect(accountChoiceLabels('Standard', []).size).toBe(0);
});

test('missing tariffs and repeated rows are not copies', () => {
  const first = { id: 1, tariff_id: 9 };
  expect(subscriptionCopyId(1, [first, first])).toBeUndefined();
  expect(
    subscriptionCopyId(1, [
      { id: 1, tariff_id: null },
      { id: 2, tariff_id: null },
    ]),
  ).toBeUndefined();
  expect(subscriptionCopyId(7, [first, { ...first, id: 2 }])).toBeUndefined();
});
