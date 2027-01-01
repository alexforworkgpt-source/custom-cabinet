import { useState, useRef, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { copyToClipboard } from '@/utils/clipboard';
import { cn } from '@/lib/utils';
export function CopyableField({ label, value }: { label: string; value: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  const handleCopy = useCallback(async () => {
    try {
      await copyToClipboard(value);
      setCopied(true);
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      timeoutRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard write failed silently
    }
  }, [value]);

  return (
    <div
      role="group"
      aria-label={label}
      className="flex w-full flex-col items-stretch gap-2 rounded-xl sm:flex-row sm:items-center bg-dark-800/50 px-4 py-3"
    >
      <div className="min-w-0 flex-1 text-left">
        <p className="text-xs text-dark-400">{label}</p>
        <p className="mt-0.5 break-all font-mono text-sm text-dark-100">{value}</p>
      </div>
      <button
        type="button"
        onClick={handleCopy}
        className={cn(
          'touch-target shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
          copied
            ? 'bg-success-500/10 text-success-500'
            : 'bg-dark-700/50 text-dark-300 hover:bg-dark-600/50',
        )}
      >
        {copied ? t('landing.copied', 'Copied!') : t('landing.copy', 'Copy')}
      </button>
    </div>
  );
}
