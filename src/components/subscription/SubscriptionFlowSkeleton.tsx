import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Card } from '../data-display';
import { Skeleton, SkeletonGroup } from '../ui/skeleton';
import { PeriodOptionsSkeleton } from './PeriodOptionsSkeleton';
import { RenewalPeriodHeading } from './renewal/RenewalOptions';

interface Props {
  mode: 'renewal' | 'classic' | 'tariffs' | 'unknown';
  count?: number;
  conditions?: ReactNode;
  stepHeader?: ReactNode;
}

/** Real headers stay outside this body. Unknown catalogue sizes remain placeholders. */
export function SubscriptionFlowSkeleton({ mode, count, conditions, stepHeader }: Props) {
  const { t } = useTranslation();
  return (
    <SkeletonGroup
      className={`[&_.animate-pulse]:animate-none ${mode === 'renewal' ? 'space-y-4' : 'flex flex-col gap-6'}`}
    >
      {mode === 'renewal' ? (
        <>
          <div className="space-y-3">
            <RenewalPeriodHeading showHint={count === undefined || count > 1} />
            {count !== 0 ? (
              <PeriodOptionsSkeleton count={count} compact />
            ) : (
              <Card>
                <Skeleton className="h-5 w-36" />
              </Card>
            )}
          </div>
          <Card className="space-y-4 bg-dark-800/40 shadow-none">
            <Skeleton className="h-5 w-28" />
            <div className="flex items-center justify-between gap-3 border-t border-dark-700/65 pt-4">
              <Skeleton className="h-5 w-16" />
              <Skeleton className="h-5 w-14" />
            </div>
            <Skeleton className="h-11 rounded-lg" />
          </Card>
        </>
      ) : (mode === 'unknown' || mode === 'classic') && count !== 0 ? (
        <div className="space-y-6">
          {stepHeader ?? <Skeleton className="h-5 w-20" />}
          <div className="mb-4 text-lg font-medium text-dark-100">
            {mode === 'unknown' ? <Skeleton className="h-7 w-28" /> : t('subscription.stepPeriod')}
          </div>
          <PeriodOptionsSkeleton count={count} />
          <div className="flex gap-3 border-t border-dark-800/50 pt-4">
            <div className="relative flex-1">
              <span className="btn-primary invisible w-full" aria-hidden="true">
                {t('common.next')}
              </span>
              <Skeleton variant="card" className="absolute inset-0 h-full rounded-lg" />
            </div>
          </div>
        </div>
      ) : mode === 'tariffs' && count ? (
        <div>
          {conditions && (
            <div className="invisible" aria-hidden="true">
              {conditions}
            </div>
          )}
          <div
            className="grid auto-rows-fr grid-cols-1 gap-3 sm:grid-cols-2"
            data-tariff-options-loading
          >
            {Array.from({ length: count }, (_, index) => (
              <Card key={index} size="sm" className="flex min-w-0 flex-col sm:p-4">
                <div className="mb-2 space-y-1">
                  <Skeleton className="h-6 w-1/2 sm:h-7" />
                  <Skeleton className="h-5 w-3/4" />
                </div>
                <div className="mb-2">
                  <Skeleton className="h-5 w-2/3" />
                </div>
                <div className="mt-auto border-t border-dark-700/50 pt-2">
                  <Skeleton className="h-8 w-24" />
                  <Skeleton className="h-4 w-16" />
                </div>
                <div className="mt-2">
                  <Skeleton className="h-11 sm:h-9" />
                </div>
              </Card>
            ))}
          </div>
        </div>
      ) : (
        <Skeleton variant="card" className="h-24" />
      )}
    </SkeletonGroup>
  );
}
