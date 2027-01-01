import { mediaTypes, ticketFiles } from '../utils/ticketAttachments';
import type { TicketMediaItem } from '../types';
import { uiLocale } from '@/utils/uiLocale';
import '@/styles/cabinetPageHero.css';
import { useState, useRef, useEffect, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { motion, useReducedMotion } from 'framer-motion';
import { ticketsApi } from '../api/tickets';
import { MessageMediaGrid } from '../components/tickets/MessageMediaGrid';
import { SupportInstructionsCard } from '../components/tickets/SupportInstructionsCard';
import { infoApi } from '../api/info';
import { useAuthStore } from '../store/auth';
import { logger } from '../utils/logger';
import { checkRateLimit, getRateLimitResetTime, RATE_LIMIT_KEYS } from '../utils/rateLimit';
import { getLocalizedApiErrorMessage } from '../utils/api-error-display';
import { getSafeTicketErrorLogContext, isOpenTicketConflict } from '../utils/ticketErrors';
import type { SupportConfig, TicketDetail } from '../types';
import { Card } from '@/components/data-display/Card';
import { Button } from '@/components/primitives/Button';
import { PageEntrance, PageEntranceItem } from '@/components/motion/PageEntrance';
import { fadeIn } from '@/components/motion/transitions';
import { SubscriptionLoadingHeight } from '../components/subscription/SubscriptionLoadingHeight';
import { ChatIcon, CloseIcon, ImageIcon, PlusIcon, SendIcon } from '@/components/icons';
import { usePlatform } from '@/platform';
import { linkifyText } from '../utils/linkify';
import { resolveSupportContact } from '../utils/supportContact';
import { useSearchParams } from 'react-router';
import { TicketListSkeleton, TicketMessagesSkeleton } from '../components/tickets/SupportLoading';

const log = logger.createLogger('Support');
// Media attachment state
interface MediaAttachment {
  id: string;
  file: File;
  preview: string;
  mediaType: TicketMediaItem['type'];
  uploading: boolean;
  fileId?: string;
  error?: string;
}

export default function Support() {
  log.debug('Component loaded');

  const { t } = useTranslation();
  const reducedMotion = useReducedMotion();
  const isAdmin = useAuthStore((state) => state.isAdmin);
  const queryClient = useQueryClient();
  const { openTelegramLink, openLink } = usePlatform();
  const [searchParams] = useSearchParams();
  const requestedTicketId = Number(searchParams.get('ticket'));
  const deepLinkedTicketId =
    Number.isSafeInteger(requestedTicketId) && requestedTicketId > 0 ? requestedTicketId : null;

  const openSupportContact = useCallback(
    (config: SupportConfig) => {
      const target = resolveSupportContact(config);
      if (!target) return;
      if (target.kind === 'external') {
        openLink(target.url, { tryInstantView: false });
      } else {
        openTelegramLink(target.url);
      }
    },
    [openLink, openTelegramLink],
  );
  const [selectedTicket, setSelectedTicket] = useState<TicketDetail | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const detailRef = useRef<HTMLDivElement>(null);
  const openedTicketId = selectedTicket?.id;
  useEffect(() => {
    if (!showCreateForm && openedTicketId === undefined) return;
    if (window.matchMedia?.('(min-width: 1024px)').matches) return;
    detailRef.current?.scrollIntoView?.({
      behavior: reducedMotion ? 'instant' : 'smooth',
      block: 'start',
    });
  }, [showCreateForm, openedTicketId, reducedMotion]);

  const [newTitle, setNewTitle] = useState('');
  const [newMessage, setNewMessage] = useState('');
  const [replyMessage, setReplyMessage] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Media attachment states (multi-upload, up to 10)
  const [createAttachments, setCreateAttachments] = useState<MediaAttachment[]>([]);
  const [replyAttachments, setReplyAttachments] = useState<MediaAttachment[]>([]);
  const createFileInputRef = useRef<HTMLInputElement>(null);
  const replyFileInputRef = useRef<HTMLInputElement>(null);
  const appliedDeepLinkRef = useRef<number | null>(null);

  const blobUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const urls = blobUrlsRef;
    return () => {
      urls.current.forEach((u) => {
        URL.revokeObjectURL(u);
      });
    };
  }, []);

  const clearCreateAttachments = () => {
    createAttachments.forEach((a) => {
      if (a.preview) URL.revokeObjectURL(a.preview);
    });
    setCreateAttachments([]);
    if (createFileInputRef.current) createFileInputRef.current.value = '';
  };

  const clearReplyAttachments = () => {
    replyAttachments.forEach((a) => {
      if (a.preview) URL.revokeObjectURL(a.preview);
    });
    setReplyAttachments([]);
    if (replyFileInputRef.current) replyFileInputRef.current.value = '';
  };

  // Get support configuration
  const { data: supportConfig, isLoading: configLoading } = useQuery({
    queryKey: ['support-config'],
    queryFn: infoApi.getSupportConfig,
  });

  const { data: tickets, isLoading } = useQuery({
    queryKey: ['tickets'],
    queryFn: () => ticketsApi.getTickets({ per_page: 20 }),
    enabled: supportConfig?.tickets_enabled === true,
  });

  const { data: deepLinkedTicket } = useQuery({
    queryKey: ['ticket', deepLinkedTicketId],
    queryFn: () => ticketsApi.getTicket(deepLinkedTicketId as number),
    enabled: deepLinkedTicketId !== null,
  });

  useEffect(() => {
    if (deepLinkedTicketId === null) {
      appliedDeepLinkRef.current = null;
      return;
    }
    if (deepLinkedTicket && appliedDeepLinkRef.current !== deepLinkedTicketId) {
      appliedDeepLinkRef.current = deepLinkedTicketId;
      setSelectedTicket(deepLinkedTicket);
    }
  }, [deepLinkedTicket, deepLinkedTicketId]);

  const { data: ticketDetail, isLoading: detailLoading } = useQuery({
    queryKey: ['ticket', selectedTicket?.id],
    queryFn: () => {
      if (!selectedTicket) throw new Error('Selected ticket is required');
      return ticketsApi.getTicket(selectedTicket.id);
    },
    enabled: !!selectedTicket,
  });

  // Handle file selection (multi-upload)
  const handleFileSelect = async (
    file: File,
    setAttachments: React.Dispatch<React.SetStateAction<MediaAttachment[]>>,
  ) => {
    const mediaType = mediaTypes[file.type];

    const preview = mediaType === 'photo' ? URL.createObjectURL(file) : '';
    if (preview) blobUrlsRef.current.add(preview);
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `att_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const entry: MediaAttachment = { id, file, preview, mediaType, uploading: true };
    setAttachments((prev) => (prev.length >= 10 ? prev : [...prev, entry]));

    try {
      const result = await ticketsApi.uploadMedia(file, mediaType);
      setAttachments((prev) =>
        prev.map((a) => (a.id === id ? { ...a, uploading: false, fileId: result.file_id } : a)),
      );
    } catch {
      setAttachments((prev) =>
        prev.map((a) =>
          a.id === id ? { ...a, uploading: false, error: t('support.uploadFailed') } : a,
        ),
      );
    }
  };

  const createMutation = useMutation({
    mutationFn: async () => {
      const ready = createAttachments.filter((a): a is MediaAttachment & { fileId: string } =>
        Boolean(a.fileId),
      );
      const media =
        ready.length > 0
          ? {
              media_type: ready[0].mediaType,
              media_file_id: ready[0].fileId,
              media_items: ready.map((a) => ({ type: a.mediaType, file_id: a.fileId })),
            }
          : undefined;
      return ticketsApi.createTicket(newTitle, newMessage, media);
    },
    onSuccess: (ticket) => {
      queryClient.invalidateQueries({ queryKey: ['tickets'] });
      setShowCreateForm(false);
      setFormError(null);
      setNewTitle('');
      setNewMessage('');
      clearCreateAttachments();
      setSelectedTicket(ticket);
    },
    onError: (error) => {
      log.error('Ticket creation failed', getSafeTicketErrorLogContext(error));
      if (isOpenTicketConflict(error)) {
        setFormError(t('support.errors.alreadyOpenTicket'));
        queryClient.invalidateQueries({ queryKey: ['tickets'] });
        return;
      }
      setFormError(getLocalizedApiErrorMessage(error, t('support.errors.createFailed'), t));
    },
  });

  const replyMutation = useMutation({
    mutationFn: async () => {
      if (!selectedTicket) throw new Error('Selected ticket is required');
      const ready = replyAttachments.filter((a): a is MediaAttachment & { fileId: string } =>
        Boolean(a.fileId),
      );
      const media =
        ready.length > 0
          ? {
              media_type: ready[0].mediaType,
              media_file_id: ready[0].fileId,
              media_items: ready.map((a) => ({ type: a.mediaType, file_id: a.fileId })),
            }
          : undefined;
      await ticketsApi.addMessage(selectedTicket.id, replyMessage, media);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ticket', selectedTicket?.id] });
      setFormError(null);
      setReplyMessage('');
      clearReplyAttachments();
    },
    onError: (error) => {
      log.error('Ticket reply failed', getSafeTicketErrorLogContext(error));
      setFormError(getLocalizedApiErrorMessage(error, t('support.errors.replyFailed'), t));
    },
  });

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'open':
        return 'badge-info';
      case 'answered':
        return 'badge-success';
      case 'pending':
        return 'badge-warning';
      case 'closed':
        return 'badge-neutral';
      default:
        return 'badge-neutral';
    }
  };

  const getStatusLabel = (status: string) => {
    return t(`support.status.${status}`) || status;
  };

  // If tickets are disabled, show redirect message
  if (supportConfig && !supportConfig.tickets_enabled) {
    log.debug('Tickets disabled, config:', supportConfig);

    // Куда и чем открывать контакт — один резолв на весь блок. null → открывать
    // нечего (пустой/битый конфиг), и кнопку тогда не рендерим вовсе.
    const contact = resolveSupportContact(supportConfig);

    const getSupportMessage = () => {
      log.debug('Getting support message for type:', supportConfig.support_type);

      const title = isAdmin ? t('support.ticketsDisabled') : t('support.title');

      if (supportConfig.support_type === 'url' && supportConfig.support_url) {
        return {
          title,
          message: t('support.useExternalLink'),
          buttonText: t('support.openSupport'),
        };
      }

      // profile и любой fallback — контакт в телеграме
      const supportUsername = supportConfig.support_username || '@support';
      return {
        title,
        message: t('support.contactSupport', { username: supportUsername }),
        buttonText: t('support.contactUs'),
      };
    };

    const supportMessage = getSupportMessage();

    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <h1 className="text-2xl font-bold text-dark-50 sm:text-3xl">{supportMessage.title}</h1>
        <SupportInstructionsCard />
        <Card size="lg" className="text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-dark-800">
            <ChatIcon className="h-8 w-8 text-dark-400" />
          </div>
          <p className="mb-6 text-dark-400">{supportMessage.message}</p>
          {contact && (
            <Button onClick={() => openSupportContact(supportConfig)} fullWidth>
              {supportMessage.buttonText}
            </Button>
          )}
        </Card>
      </div>
    );
  }

  // Attachments preview component
  const AttachmentsPreview = ({
    items,
    onRemove,
  }: {
    items: MediaAttachment[];
    onRemove: (idx: number) => void;
  }) =>
    items.length === 0 ? null : (
      <div className="mt-2 flex flex-wrap gap-2">
        {items.map((att, idx) => (
          <div key={idx} className="relative">
            {att.preview ? (
              <img
                src={att.preview}
                alt="Preview"
                loading="lazy"
                className="h-16 w-16 rounded-lg border border-dark-700 object-cover"
              />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-dark-700 text-xs text-dark-400">
                {att.file.name.slice(-6)}
              </div>
            )}
            {att.uploading && (
              <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-dark-950/50">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-accent-500 border-t-transparent" />
              </div>
            )}
            {att.error && (
              <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-error-500/30">
                <span className="text-xs text-error-300">!</span>
              </div>
            )}
            <button
              type="button"
              onClick={() => onRemove(idx)}
              className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-dark-600 text-dark-300 hover:bg-error-500 hover:text-white"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    );

  const newTicketButton = (
    <Button
      className="support-hero-action min-h-11 w-full border-2 border-dark-900 disabled:opacity-100"
      disabled={supportConfig?.tickets_enabled !== true}
      onClick={() => {
        setShowCreateForm(true);
        setSelectedTicket(null);
        setFormError(null);
        clearCreateAttachments();
      }}
    >
      <PlusIcon />
      <span>{t('support.newTicket')}</span>
    </Button>
  );

  const ticketsLoading = configLoading || isLoading;

  return (
    <PageEntrance>
      <motion.div variants={fadeIn} className="mb-6 flex flex-col gap-4">
        <h1 className="mb-2 text-2xl font-bold text-dark-50 sm:text-3xl">{t('support.title')}</h1>
        <div>
          <div className="cabinet-page-hero cabinet-page-hero--support">
            <h2 className="text-base font-semibold sm:text-xl">{t('support.bannerTitle')}</h2>
            <p className="text-xs leading-snug sm:text-sm">{t('support.selectTicket')}</p>
          </div>
          <div className="relative -mt-4">{newTicketButton}</div>
        </div>
        {!showCreateForm && !selectedTicket && <SupportInstructionsCard />}
      </motion.div>

      <SubscriptionLoadingHeight
        stage={configLoading ? 'pending' : 'ready'}
        smooth={!reducedMotion}
      >
        {supportConfig?.support_type === 'both' &&
          supportConfig.support_username &&
          resolveSupportContact(supportConfig) && (
            <div className="pb-6">
              <Card size="sm" className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-dark-800">
                    <ChatIcon className="h-5 w-5 text-dark-400" />
                  </div>
                  <div>
                    <div className="text-sm font-medium text-dark-100">
                      {t('support.contactUs')}
                    </div>
                    <div className="text-xs text-dark-400">{supportConfig.support_username}</div>
                  </div>
                </div>
                <Button
                  variant="secondary"
                  className="shrink-0 whitespace-nowrap"
                  onClick={() => openSupportContact(supportConfig)}
                >
                  {t('support.writeButton', 'Написать')}
                </Button>
              </Card>
            </div>
          )}
      </SubscriptionLoadingHeight>

      <PageEntranceItem className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Tickets List */}
        <Card size="sm" className="lg:col-span-1">
          <h2 className="mb-4 text-lg font-semibold text-dark-100">{t('support.yourTickets')}</h2>

          <SubscriptionLoadingHeight
            stage={ticketsLoading ? 'pending' : 'ready'}
            smooth={!reducedMotion}
          >
            {ticketsLoading ? (
              <TicketListSkeleton />
            ) : tickets?.items && tickets.items.length > 0 ? (
              <div className="min-h-[200px] space-y-2">
                {tickets.items.map((ticket) => (
                  <button
                    key={ticket.id}
                    onClick={() => {
                      setSelectedTicket(ticket as unknown as TicketDetail);
                      setShowCreateForm(false);
                      setFormError(null);
                      clearReplyAttachments();
                    }}
                    className={`w-full rounded-xl border p-4 text-left transition-all ${
                      selectedTicket?.id === ticket.id
                        ? 'border-accent-500 bg-accent-500/10'
                        : 'border-dark-700/50 bg-dark-800/30 hover:border-dark-600'
                    }`}
                  >
                    <div className="mb-2 flex items-start justify-between gap-2">
                      <div className="truncate font-medium text-dark-100">{ticket.title}</div>
                      <span className={`${getStatusBadge(ticket.status)} flex-shrink-0`}>
                        {getStatusLabel(ticket.status)}
                      </span>
                    </div>
                    <div className="text-xs text-dark-500">
                      {new Date(ticket.updated_at).toLocaleDateString(uiLocale())}
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="py-12 text-center">
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-dark-800">
                  <ChatIcon className="h-8 w-8 text-dark-500" />
                </div>
                <div className="text-dark-400">{t('support.noTickets')}</div>
              </div>
            )}
          </SubscriptionLoadingHeight>
        </Card>

        {/* Ticket Detail / Create Form */}
        <Card
          size="md"
          ref={detailRef}
          className={`scroll-mt-24 lg:col-span-2 ${!showCreateForm && !selectedTicket ? 'hidden md:block' : ''}`}
        >
          {showCreateForm ? (
            <div>
              <h2 className="mb-6 text-lg font-semibold text-dark-100">
                {t('support.createTicket')}
              </h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setFormError(null);
                  // Rate limit: max 3 tickets per 60 seconds
                  if (!checkRateLimit(RATE_LIMIT_KEYS.TICKET_CREATE, 3, 60000)) {
                    const resetTime = getRateLimitResetTime(RATE_LIMIT_KEYS.TICKET_CREATE);
                    setFormError(t('support.tooManyRequests', { seconds: resetTime }));
                    return;
                  }
                  createMutation.mutate();
                }}
                className="space-y-4"
              >
                <div>
                  <label htmlFor="support-subject" className="label">
                    {t('support.subject')}
                  </label>
                  <input
                    id="support-subject"
                    type="text"
                    className="input"
                    placeholder={t('support.subjectPlaceholder')}
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    required
                    minLength={3}
                    maxLength={255}
                  />
                </div>
                <div>
                  <label htmlFor="support-message" className="label">
                    {t('support.message')}
                  </label>
                  <textarea
                    id="support-message"
                    className="input min-h-[150px]"
                    placeholder={t('support.messagePlaceholder')}
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    required
                    minLength={10}
                    maxLength={4000}
                  />
                </div>

                {/* Media attachments for create */}
                <div>
                  <input
                    ref={createFileInputRef}
                    type="file"
                    accept={Object.keys(mediaTypes).join(',')}
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      const files = ticketFiles(e.target.files, createAttachments.length);
                      files.forEach((file) => {
                        void handleFileSelect(file, setCreateAttachments);
                      });
                      e.target.value = '';
                    }}
                  />
                  <AttachmentsPreview
                    items={createAttachments}
                    onRemove={(idx) =>
                      setCreateAttachments((prev) => {
                        const removed = prev[idx];
                        if (removed?.preview) URL.revokeObjectURL(removed.preview);
                        return prev.filter((_, i) => i !== idx);
                      })
                    }
                  />
                  {createAttachments.length < 10 && (
                    <button
                      type="button"
                      onClick={() => createFileInputRef.current?.click()}
                      disabled={createAttachments.some((a) => a.uploading)}
                      className="mt-2 flex items-center gap-2 text-sm text-dark-400 transition-colors hover:text-dark-200 disabled:opacity-50"
                    >
                      <ImageIcon />
                      {t('support.attachMedia')}{' '}
                      {createAttachments.length > 0 && `(${createAttachments.length}/10)`}
                    </button>
                  )}
                </div>

                {formError && (
                  <div className="rounded-xl border border-error-500/30 bg-error-500/10 p-3 text-sm text-error-400">
                    {formError}
                  </div>
                )}

                <div className="flex gap-3">
                  <Button
                    type="submit"
                    disabled={createAttachments.some((a) => a.uploading)}
                    loading={createMutation.isPending}
                  >
                    <SendIcon className="h-4 w-4" />
                    <span className="ml-2">{t('support.send')}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setShowCreateForm(false);
                      setFormError(null);
                      clearCreateAttachments();
                    }}
                  >
                    {t('common.cancel')}
                  </Button>
                </div>
              </form>
            </div>
          ) : selectedTicket ? (
            <div className="flex h-full flex-col">
              <div className="mb-6 flex flex-col gap-2 border-b border-dark-800/50 pb-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-dark-100">
                    {ticketDetail?.title || selectedTicket.title}
                  </h2>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className={getStatusBadge(ticketDetail?.status || selectedTicket.status)}>
                      {getStatusLabel(ticketDetail?.status || selectedTicket.status)}
                    </span>
                    <span className="text-xs text-dark-500">
                      {t('support.created')}{' '}
                      {new Date(selectedTicket.created_at).toLocaleDateString(uiLocale())}
                    </span>
                  </div>
                </div>
              </div>

              {/* Messages */}
              <div className="scrollbar-hide mb-6 h-64 shrink-0 space-y-4 overflow-y-auto sm:h-96">
                {detailLoading ? (
                  <TicketMessagesSkeleton />
                ) : (
                  ticketDetail?.messages?.map((msg) => (
                    <div
                      key={msg.id}
                      className={`rounded-xl p-4 ${
                        msg.is_from_admin
                          ? 'ml-4 border border-accent-500/20 bg-accent-500/10'
                          : 'mr-4 border border-dark-700/30 bg-dark-800/50'
                      }`}
                    >
                      <div className="mb-2 flex items-center justify-between">
                        <span
                          className={`text-xs font-medium ${msg.is_from_admin ? 'text-accent-400' : 'text-dark-400'}`}
                        >
                          {msg.is_from_admin ? t('support.supportTeam') : t('support.you')}
                        </span>
                        <span className="text-xs text-dark-500">
                          {new Date(msg.created_at).toLocaleString(uiLocale())}
                        </span>
                      </div>
                      {msg.message_text && (
                        <div
                          className="whitespace-pre-wrap break-words text-dark-200 [&_a]:text-accent-400 [&_a]:underline"
                          // biome-ignore lint/security/noDangerouslySetInnerHtml: linkifyText sanitizes message text with a strict DOMPurify allowlist.
                          dangerouslySetInnerHTML={{ __html: linkifyText(msg.message_text) }}
                        />
                      )}
                      {/* Display media if present */}
                      <MessageMediaGrid message={msg} />
                    </div>
                  ))
                )}
              </div>

              {/* Reply Form */}
              {(ticketDetail?.status ?? selectedTicket.status) !== 'closed' &&
                !ticketDetail?.is_reply_blocked && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      setFormError(null);
                      // Rate limit: max 5 replies per 30 seconds
                      if (!checkRateLimit(RATE_LIMIT_KEYS.TICKET_REPLY, 5, 30000)) {
                        const resetTime = getRateLimitResetTime(RATE_LIMIT_KEYS.TICKET_REPLY);
                        setFormError(t('support.tooManyRequests', { seconds: resetTime }));
                        return;
                      }
                      replyMutation.mutate();
                    }}
                    className="border-t border-dark-800/50 pt-4"
                  >
                    <div className="space-y-3">
                      <div className="flex gap-3">
                        <textarea
                          className="input min-h-[80px] flex-1"
                          placeholder={t('support.replyPlaceholder')}
                          value={replyMessage}
                          onChange={(e) => setReplyMessage(e.target.value)}
                          maxLength={4000}
                        />
                      </div>

                      {/* Media attachments for reply */}
                      <div>
                        <input
                          ref={replyFileInputRef}
                          type="file"
                          accept={Object.keys(mediaTypes).join(',')}
                          multiple
                          className="hidden"
                          onChange={(e) => {
                            const files = ticketFiles(e.target.files, replyAttachments.length);
                            files.forEach((file) => {
                              void handleFileSelect(file, setReplyAttachments);
                            });
                            e.target.value = '';
                          }}
                        />
                        <AttachmentsPreview
                          items={replyAttachments}
                          onRemove={(idx) =>
                            setReplyAttachments((prev) => {
                              const removed = prev[idx];
                              if (removed?.preview) URL.revokeObjectURL(removed.preview);
                              return prev.filter((_, i) => i !== idx);
                            })
                          }
                        />
                      </div>
                      <div className="flex items-center justify-between">
                        {replyAttachments.length < 10 && (
                          <button
                            type="button"
                            onClick={() => replyFileInputRef.current?.click()}
                            disabled={replyAttachments.some((a) => a.uploading)}
                            className="flex items-center gap-2 text-sm text-dark-400 transition-colors hover:text-dark-200 disabled:opacity-50"
                          >
                            <ImageIcon />
                            {t('support.attachMedia')}{' '}
                            {replyAttachments.length > 0 && `(${replyAttachments.length}/10)`}
                          </button>
                        )}

                        <Button
                          type="submit"
                          disabled={
                            (!replyMessage.trim() &&
                              replyAttachments.filter((a) => a.fileId).length === 0) ||
                            replyAttachments.some((a) => a.uploading)
                          }
                          loading={replyMutation.isPending}
                        >
                          <SendIcon className="h-4 w-4" />
                        </Button>
                      </div>
                      {formError && (
                        <div className="mt-2 rounded-lg border border-error-500/30 bg-error-500/10 p-2 text-sm text-error-400">
                          {formError}
                        </div>
                      )}
                    </div>
                  </form>
                )}

              {ticketDetail?.is_reply_blocked && (
                <div className="border-t border-dark-800/50 py-4 text-center text-sm text-dark-500">
                  {t('support.repliesDisabled')}
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-16">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-dark-800">
                <svg
                  className="h-8 w-8 text-dark-500"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={1.5}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M20.25 8.511c.884.284 1.5 1.128 1.5 2.097v4.286c0 1.136-.847 2.1-1.98 2.193-.34.027-.68.052-1.02.072v3.091l-3-3c-1.354 0-2.694-.055-4.02-.163a2.115 2.115 0 01-.825-.242m9.345-8.334a2.126 2.126 0 00-.476-.095 48.64 48.64 0 00-8.048 0c-1.131.094-1.976 1.057-1.976 2.192v4.286c0 .837.46 1.58 1.155 1.951m9.345-8.334V6.637c0-1.621-1.152-3.026-2.76-3.235A48.455 48.455 0 0011.25 3c-2.115 0-4.198.137-6.24.402-1.608.209-2.76 1.614-2.76 3.235v6.226c0 1.621 1.152 3.026 2.76 3.235.577.075 1.157.14 1.74.194V21l4.155-4.155"
                  />
                </svg>
              </div>
              <div className="text-dark-400">{t('support.selectTicket')}</div>
            </div>
          )}
        </Card>
      </PageEntranceItem>
    </PageEntrance>
  );
}
