import { useEffect } from 'react';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { EyeIcon, UserIcon, XIcon, SearchIcon, TrophyIcon } from '@/components/icons';
import { useLivePrivateWindows } from '@/components/raffles/admin/useLivePrivateWindows';
import { useRaffleLive } from '@/components/raffles/admin/useRaffleLive';
import { RaffleLiveResults } from '@/components/raffles/admin/RaffleLiveResults';
import { LoadError } from '@/components/raffles/admin/ui';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

function LivePanel({ id }: { id: number }) {
  const { t } = useTranslation();
  const raffle = useRaffleLive(id);
  const { live, query, card, notice } = raffle;
  const windows = useLivePrivateWindows(id, card ? (raffle.lookup?.lookup_id ?? null) : null);
  useEffect(() => {
    if (!live?.title) return;
    const original = document.title;
    document.title = live.title;
    return () => {
      document.title = original;
    };
  }, [live?.title]);
  if (query.isLoading)
    return (
      <div className="min-h-screen bg-dark-950 p-6">
        <SkeletonGroup className="mx-auto max-w-5xl space-y-4">
          <Skeleton className="h-10 w-full max-w-80" />
          <Skeleton variant="card" className="h-64" />
        </SkeletonGroup>
      </div>
    );
  if (query.isError || !live)
    return (
      <div className="min-h-screen bg-dark-950 p-6">
        <LoadError onRetry={() => query.refetch()} />
      </div>
    );
  return (
    <div className="min-h-screen bg-dark-950 px-4 py-6 text-dark-100 sm:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="space-y-2 text-center">
          <h1 className="break-words text-3xl font-bold text-dark-50 sm:text-4xl">{live.title}</h1>
          <div className="flex flex-wrap justify-center gap-4 text-lg text-dark-200">
            <span>{t('admin.raffles.live.total', { count: live.total_entries })}</span>
            <span>
              {live.total_entries === 0
                ? t('admin.raffles.live.noEntries')
                : t('admin.raffles.live.range', { min: live.range.min, max: live.range.max })}
            </span>
          </div>
          <p className="text-sm text-dark-400">
            {t('admin.raffles.form.onePrizePerUser')}:{' '}
            {t(live.one_prize_per_user ? 'common.yes' : 'common.no')}
          </p>
        </header>
        {!raffle.frozen && (
          <p
            role="alert"
            className="rounded-2xl bg-warning-500/10 p-4 text-center text-warning-400"
          >
            {t('admin.raffles.live.notFrozen')}
          </p>
        )}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            windows.hideAll();
            raffle.submit();
          }}
          className="mx-auto flex max-w-xl flex-wrap gap-2"
        >
          <label
            htmlFor="raffle-ticket-number"
            className="w-full text-sm font-medium text-dark-300"
          >
            {t('admin.raffles.live.inputLabel')}
          </label>
          <input
            id="raffle-ticket-number"
            className="input min-w-[8rem] flex-1 text-center text-2xl font-bold tabular-nums"
            value={raffle.input}
            maxLength={64}
            inputMode="numeric"
            autoComplete="off"
            placeholder={t('admin.raffles.live.inputPlaceholder')}
            disabled={!raffle.frozen || raffle.busy}
            onChange={(event) => raffle.setInput(event.target.value)}
          />
          <button
            type="submit"
            className="btn-primary whitespace-nowrap"
            disabled={!raffle.frozen || raffle.busy}
          >
            <SearchIcon className="h-5 w-5" />
            {t('admin.raffles.live.find')}
          </button>
        </form>
        {notice && (
          <p
            role={notice.tone === 'success' ? 'status' : 'alert'}
            className={cn(
              'mx-auto max-w-xl rounded-2xl p-4 text-center text-lg',
              notice.tone === 'success' && 'bg-success-500/10 text-success-400',
              notice.tone === 'warning' && 'bg-warning-500/10 text-warning-400',
              notice.tone === 'error' && 'bg-error-500/10 text-error-400',
            )}
          >
            {notice.text}
          </p>
        )}
        {card && (
          <section
            aria-label={t('admin.raffles.live.winnerCard')}
            className="bento-card mx-auto max-w-xl space-y-4 text-center"
          >
            <TrophyIcon className="mx-auto h-10 w-10 text-accent-400" />
            <div className="text-6xl font-black tabular-nums text-dark-50">{card.live_number}</div>
            <div className="break-all font-mono text-sm text-dark-400">{card.public_code}</div>
            <div className="flex flex-wrap justify-center gap-2">
              {windows.canContacts &&
                (windows.contactsOpen ? (
                  <button type="button" className="btn-secondary" onClick={windows.hideAll}>
                    <XIcon className="h-4 w-4" />
                    {t('admin.raffles.live.hideContacts')}
                  </button>
                ) : (
                  <button type="button" className="btn-secondary" onClick={windows.showContacts}>
                    <EyeIcon className="h-4 w-4" />
                    {t('admin.raffles.live.showContacts')}
                  </button>
                ))}
              {windows.canProfile && (
                <button type="button" className="btn-secondary" onClick={windows.showProfile}>
                  <UserIcon className="h-4 w-4" />
                  {t('admin.raffles.live.openProfile')}
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-end justify-center gap-2">
              <label className="min-w-0 max-w-full text-start">
                <span className="mb-1 block text-xs text-dark-400">
                  {t('admin.raffles.live.prize')}
                </span>
                <select
                  className="input w-full"
                  aria-label={t('admin.raffles.live.prize')}
                  value={raffle.prizeId}
                  disabled={raffle.busy}
                  onChange={(e) => raffle.selectPrize(e.target.value ? Number(e.target.value) : '')}
                >
                  <option value="">{t('admin.raffles.live.choosePrize')}</option>
                  {raffle.freePrizes.map((prize) => (
                    <option key={prize.id} value={prize.id}>
                      {prize.title} ({prize.slots.filter((slot) => slot.winner_id == null).length}/
                      {prize.quantity})
                    </option>
                  ))}
                </select>
              </label>
              {raffle.prizeId !== '' && (
                <label className="text-start">
                  <span className="mb-1 block text-xs text-dark-400">
                    {t('admin.raffles.live.slot')}
                  </span>
                  <select
                    className="input"
                    aria-label={t('admin.raffles.live.slot')}
                    value={raffle.slotNo}
                    disabled={raffle.busy}
                    onChange={(e) => raffle.setSlotNo(e.target.value ? Number(e.target.value) : '')}
                  >
                    <option value="">{t('admin.raffles.live.chooseSlot')}</option>
                    {raffle.freeSlots.map((slot) => (
                      <option key={slot.slot_no} value={slot.slot_no}>
                        {t('admin.raffles.winners.slot', { n: slot.slot_no })}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button
                type="button"
                className="btn-primary"
                disabled={
                  raffle.busy ||
                  raffle.prizeId === '' ||
                  raffle.slotNo === '' ||
                  !raffle.freeSlots.some((slot) => slot.slot_no === raffle.slotNo)
                }
                onClick={raffle.fix}
              >
                {t('admin.raffles.live.fix')}
              </button>
            </div>
          </section>
        )}
        <RaffleLiveResults
          live={live}
          selectedNumber={card?.live_number}
          busy={raffle.busy}
          onRevoke={raffle.revoke}
        />
        <p className="text-center text-xs text-dark-500">{t('admin.raffles.live.desktopHint')}</p>
      </div>
    </div>
  );
}

export default function AdminRaffleLive() {
  const { t } = useTranslation();
  const raw = useParams().id ?? '';
  const id = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(id) || id <= 0)
    return (
      <p role="alert" className="p-6 text-error-400">
        {t('admin.raffles.live.loadFailed')}
      </p>
    );
  return <LivePanel key={id} id={id} />;
}
