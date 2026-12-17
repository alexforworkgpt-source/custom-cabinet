import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QRCodeSVG } from 'qrcode.react';
import { hasTemplates } from '@/utils/templateEngine';
import type { AppConfig, LocalizedText, RemnawaveBlockClient } from '@/types';
import { CheckIcon, CopyIcon, DevicesIcon } from '@/components/icons';
import { copyToClipboard } from '@/utils/clipboard';

import TvQuickConnect from './TvQuickConnect';

const panel = 'space-y-2 rounded-2xl border border-dark-700/50 bg-dark-800/50 p-3';
const secondary =
  'btn-secondary min-w-0 w-full justify-center gap-2 px-2 whitespace-normal [overflow-wrap:anywhere]';
const prefix = 'subscription.connection.otherDevice';

function CopyLink({ url, label }: { url: string; label: string }) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<'ok' | 'failed'>();
  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => setStatus(undefined), 2000);
    return () => clearTimeout(timer);
  }, [status]);
  const Icon = status === 'ok' ? CheckIcon : CopyIcon;
  return (
    <button
      type="button"
      className={secondary}
      onClick={async () => {
        try {
          await copyToClipboard(url);
          setStatus('ok');
        } catch {
          setStatus('failed');
        }
      }}
    >
      <Icon className="h-5 w-5 shrink-0" />
      <span aria-live="polite">
        {status === 'ok'
          ? t('subscription.connection.copied')
          : status
            ? t(`${prefix}.failure`)
            : label}
      </span>
    </button>
  );
}

function Code({ url, title }: { url: string; title: string }) {
  return (
    <div className="mx-auto w-fit max-w-full rounded-2xl bg-white p-3">
      <QRCodeSVG
        value={url}
        size={160}
        level="M"
        role="img"
        aria-label={title}
        className="h-auto max-w-full [@media(max-height:620px)]:w-36"
      />
    </div>
  );
}

type LinkProps = { url: string | null; hidden: boolean };
function SubscriptionCode({ url, hidden }: LinkProps) {
  const { t } = useTranslation();
  if (!url) return null;
  return (
    <>
      <p className="text-sm text-dark-300">{t(`${prefix}.scan`)}</p>
      <Code url={url} title={t('subscription.connection.qrTitle')} />
      {!hidden && <CopyLink key={url} url={url} label={t(`${prefix}.copy`)} />}
      <p className="text-xs text-dark-400">{t(`${prefix}.private`)}</p>
    </>
  );
}

interface PickerProps extends LinkProps {
  config: AppConfig;
  platforms: string[];
  name: (key: string) => string;
  svg: (key?: string) => string;
  choose: (platform: string) => void;
}
export function OtherDevicePicker({
  config,
  platforms,
  name,
  svg,
  choose,
  url,
  hidden,
}: PickerProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-3">
      {url && (
        <div className={panel}>
          <button
            type="button"
            className="flex min-h-11 w-full items-center justify-between gap-2 text-start text-sm font-semibold text-accent-400"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {t(`${prefix}.quick`)}
            <span className="shrink-0">{open ? '− QR' : '+ QR'}</span>
          </button>
          {open && <SubscriptionCode url={url} hidden={hidden} />}
        </div>
      )}
      <p className="text-sm text-dark-400">{t(`${prefix}.pick`)}</p>
      <div className="grid grid-cols-2 gap-2">
        {platforms.map((k) => {
          const icon = svg(config.platforms[k].svgIconKey);
          return (
            <button
              key={k}
              type="button"
              onClick={() => choose(k)}
              className="flex min-h-[4.5rem] min-w-0 flex-col items-center justify-center gap-1 rounded-2xl border border-dark-700/50 bg-dark-800/70 p-2 text-center text-sm font-medium text-dark-100 transition-colors hover:border-accent-500/60 hover:bg-dark-700/70"
            >
              {icon ? (
                <span
                  aria-hidden="true"
                  className="h-7 w-7 [&>svg]:h-full [&>svg]:w-full"
                  // biome-ignore lint/security/noDangerouslySetInnerHtml: InstallationGuide sanitizes configured SVGs with DOMPurify.
                  dangerouslySetInnerHTML={{ __html: icon }}
                />
              ) : (
                <DevicesIcon className="h-6 w-6" />
              )}
              <span className="max-w-full [overflow-wrap:anywhere]">{name(k)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function OtherDeviceInstall({
  blocks,
  localize,
  mobile,
  device,
  app,
}: {
  blocks: RemnawaveBlockClient[];
  localize: (text: LocalizedText) => string;
  mobile: boolean;
  device: string;
  app: string;
}) {
  const { t } = useTranslation();
  const [shown, setShown] = useState<string>();
  const links = blocks
    .flatMap((block) => block.buttons ?? [])
    .flatMap((button) => {
      const url = button.link || button.url;
      if (!url || !URL.canParse(url) || !/^https:\/\//i.test(url) || hasTemplates(url)) return [];
      return [{ url, label: localize(button.text) || app }];
    });
  const grouped = mobile && links.length > 1;
  return (
    <div className={panel}>
      <p className="text-sm text-dark-300">{t(`${prefix}.install`, { app, device })}</p>
      {links.length === 0 && (
        <p className="text-sm text-dark-400">
          {t('subscription.connection.installUnavailable', { app })}
        </p>
      )}
      {links.map(({ url, label }, index) => {
        const key = `${index}-${url}`;
        return (
          <div
            key={key}
            className="space-y-1"
            role={grouped ? 'group' : undefined}
            aria-label={grouped ? label : undefined}
          >
            {grouped && (
              <p className="text-sm font-semibold text-dark-100 [overflow-wrap:anywhere]">
                {label}
              </p>
            )}
            <div className={grouped ? 'grid grid-cols-[2fr_3fr] gap-2' : 'space-y-2'}>
              {mobile && (
                <button
                  type="button"
                  className={secondary}
                  aria-expanded={shown === key}
                  onClick={() => setShown(shown === key ? undefined : key)}
                >
                  {t('subscription.connection.qrButton')}
                  {!grouped && ` · ${label}`}
                </button>
              )}
              <CopyLink
                url={url}
                label={
                  grouped
                    ? t('common.copy')
                    : links.length === 1
                      ? t(`${prefix}.copyInstall`)
                      : `${t('subscription.connection.copyLink')} · ${label}`
                }
              />
            </div>
            {shown === key && <Code url={url} title={label} />}
          </div>
        );
      })}
      <p className="text-xs text-dark-400">{t(`${prefix}.installed`)}</p>
    </div>
  );
}

export function OtherDeviceTransfer({
  url,
  hidden,
  device,
  app,
  next,
  mobile,
  tv,
  isLight,
}: LinkProps & {
  tv: boolean;
  isLight: boolean;
  mobile: boolean;
  device: string;
  app: string;
  next: () => void;
}) {
  const { t } = useTranslation();
  const [showCode, setShowCode] = useState(false);
  return (
    <div className="space-y-2 [@media(max-height:620px)]:space-y-1">
      <div
        className={`${panel} [@media(max-height:620px)]:space-y-1 [@media(max-height:620px)]:p-2`}
      >
        <p className="text-sm font-semibold text-dark-100">
          {device} · {app}
        </p>
        {!url ? (
          <p>{t(`${prefix}.unavailable`)}</p>
        ) : tv ? (
          <TvQuickConnect isLight={isLight} subscriptionUrl={url} />
        ) : (
          <>
            {mobile || hidden || showCode ? (
              <SubscriptionCode url={url} hidden={hidden} />
            ) : (
              <>
                <p className="text-sm text-dark-300">{t(`${prefix}.paste`, { app })}</p>
                <CopyLink key={url} url={url} label={t(`${prefix}.copy`)} />
                <p className="text-xs text-dark-400">{t(`${prefix}.private`)}</p>
              </>
            )}
            {!mobile && !hidden && (
              <button
                type="button"
                className="btn-ghost w-full text-accent-400"
                aria-expanded={showCode}
                onClick={() => setShowCode(!showCode)}
              >
                {t(showCode ? `${prefix}.hide` : `${prefix}.show`)}
              </button>
            )}
          </>
        )}
      </div>
      {url && (
        <button type="button" className={secondary} onClick={next}>
          {t('common.next')}
        </button>
      )}
    </div>
  );
}
