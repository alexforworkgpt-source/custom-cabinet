import { PeriodCardContent } from './PeriodCardContent';

/** Same typography and grid footprint as actual period cards, without selectable prices. */
export function PeriodOptionsSkeleton({
  count = 6,
  compact = false,
}: {
  count?: number;
  compact?: boolean;
}) {
  return (
    <div
      className="grid auto-rows-fr grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 [&_.animate-pulse]:scale-y-[0.65]"
      data-period-options-loading
    >
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className={
            compact
              ? 'bento-card-hover period-option animate-none flex min-w-0 flex-col !px-1.5 !py-2 light:border-2 min-[375px]:!p-3 sm:!p-4'
              : 'bento-card-hover period-option animate-none flex min-w-0 flex-col !p-3 light:border-2 sm:!p-4'
          }
        >
          <PeriodCardContent label="" price="" periodDays={30} loading />
        </div>
      ))}
    </div>
  );
}
