import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { PurchaseAccountAccess } from '@/components/subscription/PurchaseAccountAccess';

export default function AutoLogin() {
  const [params, setParams] = useSearchParams();
  const [token] = useState(() => params.get('token'));

  useEffect(() => {
    // Prevent referrer leaking the token
    const meta = document.createElement('meta');
    meta.name = 'referrer';
    meta.content = 'no-referrer';
    document.head.appendChild(meta);
    return () => {
      document.head.removeChild(meta);
    };
  }, []);

  useEffect(() => {
    if (params.has('token')) setParams({}, { replace: true });
  }, [params, setParams]);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-dark-950 px-4">
      <div className="w-full max-w-sm rounded-2xl border border-dark-800/50 bg-dark-900/50 p-8 text-center">
        <PurchaseAccountAccess autoGuest token={token} />
      </div>
    </div>
  );
}
