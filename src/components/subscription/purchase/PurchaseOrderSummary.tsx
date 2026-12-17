import type { ComponentType } from 'react';
import {
  ArrowDownIcon,
  CalendarIcon,
  DevicesIcon,
  DocumentIcon,
  ServerIcon,
  TagIcon,
  WalletIcon,
} from '../../icons';
import { Skeleton, SkeletonGroup } from '../../ui/skeleton';

const summaryClasses = 'w-full space-y-3 rounded-xl bg-dark-800/70 p-4 sm:p-5';

interface IconProps {
  className?: string;
}

interface PurchaseOrderSummaryProps {
  breakdown: { label: string; value: string }[];
  traffic?: { label: string; value: string };
  details?: Partial<Record<BreakdownKind, string>>;
  totalLabel: string;
  totalValue: string;
  originalTotalValue?: string | null;
  discountLabel?: string;
  discountValue?: string | null;
}

type BreakdownKind = 'devices' | 'traffic' | 'servers' | 'period' | 'other';

const breakdownMatchers: Array<[RegExp, BreakdownKind, ComponentType<IconProps>]> = [
  [/device|устрой|دستگاه|设备/i, 'devices', DevicesIcon],
  [/traffic|траф|ترافیک|流量/i, 'traffic', ArrowDownIcon],
  [/server|сервер|سرور|服务器/i, 'servers', ServerIcon],
  [/period|month|day|период|месяц|дн|دوره|روز|周期|天/i, 'period', CalendarIcon],
];

function getBreakdownPresentation(label: string) {
  const match = breakdownMatchers.find(([pattern]) => pattern.test(label));
  return match
    ? { kind: match[1], icon: match[2] }
    : { kind: 'other' as const, icon: DocumentIcon };
}

function normalizeVolume(text: string) {
  return text.replace(/\s/g, '').toLowerCase();
}

function RowIcon({
  icon: Icon,
  tone = 'accent',
}: {
  icon: ComponentType<IconProps>;
  tone?: 'accent' | 'success';
}) {
  return (
    <span
      data-order-summary-icon-tone={tone}
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
        tone === 'success'
          ? 'bg-success-500/10 text-success-400'
          : 'bg-accent-500/10 text-accent-400'
      }`}
    >
      <Icon className="h-4 w-4" />
    </span>
  );
}

export function PurchaseOrderSummary({
  breakdown,
  traffic,
  details,
  totalLabel,
  totalValue,
  originalTotalValue,
  discountLabel,
  discountValue,
}: PurchaseOrderSummaryProps) {
  const trafficRow =
    traffic && breakdown.find((item) => getBreakdownPresentation(item.label).kind === 'traffic');
  const rows = traffic && !trafficRow ? [...breakdown, traffic] : breakdown;
  // API labels can include the volume with either a regular or a non-breaking space.
  const trafficDetail =
    traffic &&
    trafficRow &&
    ![trafficRow.label, trafficRow.value].some((text) =>
      normalizeVolume(text).includes(normalizeVolume(traffic.value)),
    )
      ? traffic.value
      : undefined;
  return (
    <div data-order-summary className={summaryClasses}>
      {rows.map((item, idx) => {
        const { kind, icon: Icon } = getBreakdownPresentation(item.label);
        const detail = item === trafficRow ? trafficDetail : details?.[kind];
        return (
          <div
            key={`${item.label}-${idx}`}
            data-order-summary-row
            className="flex items-center gap-2.5 text-xs sm:gap-3 sm:text-sm"
          >
            <RowIcon icon={Icon} />
            <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 sm:gap-4">
              <span className="min-w-0 text-dark-300">{item.label}</span>
              {detail ? (
                <span data-order-summary-detail className="shrink-0 text-dark-200">
                  {detail}
                </span>
              ) : null}
              <span className="shrink-0 font-medium text-dark-100">{item.value}</span>
            </div>
          </div>
        );
      })}

      {discountLabel && discountValue ? (
        <div
          data-order-summary-row
          className="flex items-center gap-3 border-t border-dark-700/50 pt-3 text-sm"
        >
          <RowIcon icon={TagIcon} tone="success" />
          <span className="min-w-0 flex-1 text-success-400">{discountLabel}</span>
          <span className="shrink-0 font-medium text-success-400">{discountValue}</span>
        </div>
      ) : null}

      <div
        data-order-summary-row
        className="flex items-center gap-3 border-t border-dark-700/50 pt-3 text-sm"
      >
        <RowIcon icon={WalletIcon} />
        <span className="min-w-0 flex-1 font-semibold text-dark-200">{totalLabel}</span>
        <div className="shrink-0 text-right">
          <div className="text-xl font-bold text-accent-400">{totalValue}</div>
          {originalTotalValue ? (
            <div className="text-xs text-dark-500 line-through">{originalTotalValue}</div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function PurchaseOrderSummarySkeleton() {
  return (
    <SkeletonGroup className={summaryClasses}>
      <div className="flex items-center gap-3 border-t border-dark-700/50 pt-3">
        <Skeleton className="h-8 w-8 shrink-0" />
        <Skeleton className="h-5 w-20" />
        <Skeleton className="ms-auto h-7 w-16 shrink-0" />
      </div>
    </SkeletonGroup>
  );
}
