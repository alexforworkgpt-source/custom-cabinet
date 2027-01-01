import { useEffect, useState } from 'react';
import { useYooKassaStatus } from '@/hooks/useYooKassaStatus';
import { loadTopUpPendingInfo } from '@/utils/topUpStorage';
import { useQueryClient } from '@tanstack/react-query';
import type { SubscriptionsListResponse } from '@/types';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Button } from '@/components/primitives/Button';
import { getReadyTopUpClosePath, getTopUpReturnPath } from '@/utils/topUpReturnPath';

export default function YooKassaResult() {
  const navigate = useNavigate();
  const [attempt] = useState(loadTopUpPendingInfo);
  const status = useYooKassaStatus(attempt);
  const { paid } = status;
  useEffect(() => {
    if (paid) navigate(getTopUpReturnPath(attempt?.returnTo), { replace: true });
  }, [paid, navigate, attempt]);
  return (
    <div className="flex min-h-dvh items-center justify-center bg-dark-950 px-4">
      <div className="flex w-full max-w-md flex-col gap-4 rounded-2xl border border-dark-800/50 bg-dark-900/50 p-8 text-center">
        <YooKassaNotice {...status} />
      </div>
    </div>
  );
}

export function YooKassaNotice({
  paid,
  failed,
  checking,
  check,
  source,
}: ReturnType<typeof useYooKassaStatus>) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const client = useQueryClient();
  function close() {
    const list = client.getQueryData<SubscriptionsListResponse>(['subscriptions-list']);
    navigate(
      getReadyTopUpClosePath(
        source,
        list?.subscriptions.map((item) => item.id),
      ),
      { replace: true },
    );
  }
  return (
    <>
      {failed ? (
        <>
          <h1 className="text-xl font-bold text-dark-50">{t('balance.topUpResult.failed')}</h1>
          <p className="text-sm text-dark-300">{t('balance.topUpResult.failedDesc')}</p>
          <Button
            className="touch-target"
            onClick={() => navigate('/balance/top-up', { replace: true })}
          >
            {t('balance.topUpResult.tryAgain')}
          </Button>
        </>
      ) : checking || paid ? (
        <p role="status">{t('balance.topUpResult.awaitingPayment')}</p>
      ) : (
        <>
          <div role="alert">
            <h1 className="text-xl font-bold text-dark-50">{t('balance.topUpResult.unknown')}</h1>
            <p className="mt-2 text-sm text-dark-300">{t('balance.topUpResult.unknownDesc')}</p>
          </div>
          {check && (
            <Button className="touch-target h-auto py-3" onClick={() => void check()}>
              {t('balance.topUpResult.check')}
            </Button>
          )}
          <Button
            variant="secondary"
            className="touch-target h-auto py-3"
            onClick={() => navigate('/balance', { replace: true })}
          >
            {t('balance.topUpResult.history')}
          </Button>
        </>
      )}
      <Button className="touch-target" variant="secondary" onClick={close}>
        {t('common.close')}
      </Button>
    </>
  );
}
