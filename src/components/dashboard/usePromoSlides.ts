import { useState } from 'react';
import { safeLocal } from '@/utils/safeStorage';
import {
  raffleBannerDismissKey,
  RAFFLE_BANNER_DISMISSED_STORAGE,
  RAFFLE_BANNER_DISMISSED_LIMIT,
} from '@/utils/raffle';
import type { DashboardPromoSlide } from './dashboardPromoSlides';

function readDismissed() {
  const stored = safeLocal.getJson<unknown>(RAFFLE_BANNER_DISMISSED_STORAGE, []);
  return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : [];
}

export function usePromoSlides(
  ads: DashboardPromoSlide[],
  banner?: DashboardPromoSlide['banner'] | null,
) {
  const [dismissed, setDismissed] = useState(readDismissed);
  const key = banner && raffleBannerDismissKey(banner.id, banner.status);
  const slides: DashboardPromoSlide[] =
    banner && key && !dismissed.includes(key)
      ? [{ id: 'raffle', href: `/raffles/${banner.id}`, banner }, ...ads]
      : ads;
  function dismiss() {
    if (!key) return;
    const next = [...readDismissed().filter((id) => id !== key), key].slice(
      -RAFFLE_BANNER_DISMISSED_LIMIT,
    );
    safeLocal.setJson(RAFFLE_BANNER_DISMISSED_STORAGE, next);
    setDismissed(next);
  }
  return { slides, dismiss };
}
