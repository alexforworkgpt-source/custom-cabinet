import { useTranslation } from 'react-i18next';
import type { LiveState } from '@/api/raffles';
import { cn } from '@/lib/utils';

const MAX_GRID = 3000;
export function RaffleLiveResults({
  live,
  selectedNumber,
  busy,
  onRevoke,
}: {
  live: LiveState;
  selectedNumber?: number;
  busy: boolean;
  onRevoke: (winnerId: number) => void;
}) {
  const { t } = useTranslation();
  const won = new Set(
    live.prizes.flatMap((prize) =>
      prize.slots
        .filter((slot) => slot.winner_id != null && slot.live_number != null)
        .map((slot) => slot.live_number),
    ),
  );
  const excluded = new Set(live.excluded_numbers);
  const count = live.range.max - live.range.min + 1;
  return (
    <>
      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-dark-100">{t('admin.raffles.live.prizes')}</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {live.prizes.map((prize) => (
            <div key={prize.id} className="rounded-2xl bg-dark-800/60 p-3">
              <div className="break-words font-medium text-dark-50">{prize.title}</div>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {prize.slots.map((slot) => (
                  <div key={slot.slot_no} className="flex flex-wrap items-center gap-1">
                    <span
                      className={cn(
                        'rounded-lg px-2 py-0.5 text-sm tabular-nums',
                        slot.winner_id != null
                          ? 'bg-accent-500/15 text-accent-400'
                          : slot.needs_redraw
                            ? 'bg-error-500/15 text-error-400'
                            : 'bg-dark-700 text-dark-300',
                      )}
                    >
                      {slot.winner_id != null
                        ? `№${slot.live_number}`
                        : slot.needs_redraw
                          ? t('admin.raffles.live.redraw')
                          : t('admin.raffles.live.freeSlot')}
                    </span>
                    {live.status === 'frozen' && slot.winner_id != null && (
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={busy}
                        aria-label={`${t('admin.raffles.winners.revoke')} №${slot.live_number}`}
                        onClick={() => {
                          if (slot.winner_id != null) onRevoke(slot.winner_id);
                        }}
                      >
                        {t('admin.raffles.winners.revoke')}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
      {live.total_entries > 0 &&
        live.total_entries <= MAX_GRID &&
        Number.isSafeInteger(count) &&
        count > 0 &&
        count <= MAX_GRID && (
          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-dark-100">
              {t('admin.raffles.live.numbers')}
            </h2>
            <ol
              className="flex flex-wrap gap-1 font-mono text-xs"
              aria-label={t('admin.raffles.live.numbers')}
            >
              {Array.from({ length: count }, (_, i) => live.range.min + i).map((n) => (
                <li
                  key={n}
                  aria-label={
                    n +
                    ' · ' +
                    (excluded.has(n)
                      ? t('admin.raffles.log.result.excluded')
                      : t(won.has(n) ? 'raffle.ticketStatus.won' : 'raffle.ticketStatus.active'))
                  }
                  aria-current={selectedNumber === n ? 'true' : undefined}
                  className={cn(
                    'flex min-w-[2.5rem] items-center justify-center gap-1 rounded px-1 py-0.5 text-center tabular-nums',
                    excluded.has(n)
                      ? 'bg-dark-800 text-dark-500 line-through'
                      : won.has(n)
                        ? 'bg-accent-500 text-on-accent'
                        : 'bg-dark-800 text-dark-200',
                    selectedNumber === n && 'ring-2 ring-accent-400',
                  )}
                >
                  <span>{n}</span>
                  {!excluded.has(n) && won.has(n) && <span aria-hidden="true">✓</span>}
                </li>
              ))}
            </ol>
          </section>
        )}
      {live.snapshot_hash && (
        <p className="break-all text-center font-mono text-xs text-dark-500">
          {t('admin.raffles.live.hash')}: {live.snapshot_hash}
        </p>
      )}
    </>
  );
}
