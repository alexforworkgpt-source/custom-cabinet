import { expect, vi, it } from 'vitest';
import { contestsApi } from './contests';
const post = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ data: { is_winner: false, message: 'Locked' } }),
);
vi.mock('./client', () => ({ default: { post } }));
it('submits only the answer to the selected round', async () => {
  await contestsApi.submitAnswer(15, '2');
  expect(post).toHaveBeenCalledWith('/cabinet/contests/15/answer', { answer: '2' });
});
