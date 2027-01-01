import { localizeContestResult } from '../utils/owned-result-message';
import { useCurrency } from '../hooks/useCurrency';
import { Button } from '@/components/primitives/Button';
import { classifyContestError, contestPrizeBadge, sanitizeContestAnswer } from '../utils/contests';
import { ResponsiveOverlay } from '@/components/primitives/ResponsiveOverlay';
import { useTransientOverlayBackHandler } from '@/providers/TransientOverlayBackProvider';
import { useState, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  CONTEST_GAME_TYPES,
  contestsApi,
  type ContestInfo,
  type ContestGameData,
  type ContestResult,
} from '../api/contests';
import { GamepadIcon, TrophyIcon } from '@/components/icons';
import { WebBackButton } from '@/components/WebBackButton';
import { Card } from '@/components/data-display/Card';
import { SkeletonGroup, Skeleton } from '@/components/ui/skeleton';
import { usePageMobileNavigation } from '@/components/layout/AppShell/MobileNavigation';
import { PageEntrance, PageEntranceItem } from '@/components/motion/PageEntrance';
import { fadeIn } from '@/components/motion/transitions';

export default function Contests() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { formatWithCurrency } = useCurrency();
  const [selectedContest, setSelectedContest] = useState<ContestInfo | null>(null);
  usePageMobileNavigation(selectedContest ? 'action' : 'section');
  const [gameData, setGameData] = useState<ContestGameData | null>(null);
  const [gameError, setGameError] = useState<string | null>(null);
  // Only a 503 (nothing saved) keeps the last answer for an explicit resend.
  const [retryAnswer, setRetryAnswer] = useState<string | null>(null);

  const [result, setResult] = useState<ContestResult | null>(null);

  const {
    data: contests,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['contests'],
    queryFn: contestsApi.getContests,
  });

  const trigger = useRef<HTMLElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  const refreshContests = () => {
    // The completed round's Play button can disappear after the dialog closes.
    trigger.current = titleRef.current;
    queryClient.invalidateQueries({ queryKey: ['contests'] });
    queryClient.invalidateQueries({ queryKey: ['contests-count'] });
  };

  const handleMutationError = (err: unknown, fallbackKey: string, answer?: string) => {
    setGameError(t(fallbackKey));
    const kind = classifyContestError(err);
    if (kind === 'finished') {
      // The round cannot be played any more: drop the game and refresh the list.
      setGameData(null);
      setRetryAnswer(null);
      refreshContests();
    } else {
      setRetryAnswer(kind === 'retry' && answer !== undefined ? answer : null);
    }
  };

  const getGameMutation = useMutation({
    mutationFn: contestsApi.getContestGame,
    onSuccess: (data) => {
      setGameData(data);
      setResult(null);
      setGameError(null);
      setRetryAnswer(null);
    },
    onError: (err) => handleMutationError(err, 'contests.gameError'),
  });

  const submitAnswerMutation = useMutation({
    mutationFn: ({ roundId, answer }: { roundId: number; answer: string }) =>
      contestsApi.submitAnswer(roundId, answer),
    onSuccess: (data) => {
      setResult(data);
      setGameError(null);
      setRetryAnswer(null);
      refreshContests();
    },
    onError: (err, variables) => handleMutationError(err, 'contests.answerError', variables.answer),
  });

  const handlePlayContest = async (contest: ContestInfo) => {
    setSelectedContest(contest);
    setGameError(null);
    setRetryAnswer(null);
    getGameMutation.mutate(contest.id);
  };

  const handleSubmitAnswer = (answer: string) => {
    if (gameData && !submitAnswerMutation.isPending) {
      setGameError(null);
      submitAnswerMutation.mutate({ roundId: gameData.round_id, answer });
    }
  };

  const handleCloseGame = () => {
    if (getGameMutation.isPending || submitAnswerMutation.isPending) return;
    setSelectedContest(null);
    setGameData(null);
    setResult(null);
    setGameError(null);
    setRetryAnswer(null);
  };

  const canReturnToPlay = contests?.some(
    (item) => item.id === selectedContest?.id && !item.already_played,
  );
  useTransientOverlayBackHandler(!!selectedContest, handleCloseGame);
  const header = (
    <PageEntranceItem variants={fadeIn} className="flex items-end gap-3">
      <WebBackButton to="/profile" inPageHeading />
      <h1
        ref={titleRef}
        tabIndex={-1}
        className="min-w-0 text-2xl font-bold text-dark-50 sm:text-3xl"
      >
        {t('contests.title')}
      </h1>
    </PageEntranceItem>
  );

  if (isLoading) {
    return (
      <PageEntrance className="space-y-6">
        {header}
        <SkeletonGroup className="space-y-6">
          <Skeleton variant="card" count={3} className="h-32" />
        </SkeletonGroup>
      </PageEntrance>
    );
  }

  if (error && !contests) {
    return (
      <PageEntrance className="space-y-6">
        {header}
        <Card size="lg" className="border-error-500/20 bg-error-500/10">
          <p className="text-error-400">{t('contests.error')}</p>
        </Card>
      </PageEntrance>
    );
  }

  return (
    <PageEntrance className="space-y-6">
      {header}

      <ResponsiveOverlay
        open={!!selectedContest}
        onOpenChange={(open) => {
          if (!open) handleCloseGame();
        }}
        title={selectedContest?.name ?? t('contests.title')}
        description={gameData?.instructions || t('contests.title')}
        restoreFocusTo={canReturnToPlay ? trigger.current : titleRef.current}
        stationary
        panelClassName="max-w-lg"
        contentClassName="overflow-y-auto"
        showCloseButton={!getGameMutation.isPending && !submitAnswerMutation.isPending}
      >
        {getGameMutation.isPending && (
          <div className="flex justify-center py-8">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-accent-500 border-t-transparent" />
          </div>
        )}

        {result && (
          <div
            className={`mb-4 rounded-lg p-4 ${result.is_winner ? (result.prize_error ? 'bg-warning-500/20 text-warning-400' : 'bg-success-500/20 text-success-400') : 'bg-error-500/20 text-error-400'}`}
          >
            <p className="font-medium">{localizeContestResult(result, t, formatWithCurrency)}</p>
          </div>
        )}

        {gameError && !result && (
          <div role="alert" className="mb-4 rounded-lg bg-error-500/20 p-4 text-error-400">
            <p>{gameError}</p>
            {retryAnswer !== null && gameData && (
              <Button
                variant="secondary"
                fullWidth
                className="mt-3"
                onClick={() => handleSubmitAnswer(retryAnswer)}
                disabled={submitAnswerMutation.isPending}
              >
                {t('contests.sendAgain')}
              </Button>
            )}
          </div>
        )}
        {gameData && !result && (
          <div className="space-y-4">
            {/* Render game based on type */}
            {(gameData.game_type === CONTEST_GAME_TYPES.quest ||
              gameData.game_type === CONTEST_GAME_TYPES.locks) && (
              <div
                className={
                  gameData.game_type === CONTEST_GAME_TYPES.quest
                    ? 'grid gap-2'
                    : 'grid grid-cols-3 gap-2 sm:grid-cols-5'
                }
                style={
                  gameData.game_type === CONTEST_GAME_TYPES.quest
                    ? {
                        gridTemplateColumns: `repeat(${Math.max(1, gameData.game_data.cols || 3)}, minmax(0, 1fr))`,
                      }
                    : undefined
                }
              >
                {Array.from({
                  length:
                    gameData.game_type === CONTEST_GAME_TYPES.quest
                      ? gameData.game_data.grid_size
                      : gameData.game_data.total,
                }).map((_, i) => (
                  <button
                    key={i}
                    onClick={() => handleSubmitAnswer(String(i))}
                    disabled={submitAnswerMutation.isPending}
                    className="flex aspect-square items-center justify-center rounded-lg bg-dark-700 text-2xl transition-colors hover:bg-dark-600"
                  >
                    {gameData.game_type === CONTEST_GAME_TYPES.locks ? '🔒' : '🎛'}
                  </button>
                ))}
              </div>
            )}

            {gameData.game_type === CONTEST_GAME_TYPES.server && (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {gameData.game_data.flags?.map((flag: string, i: number) => (
                  <button
                    key={i}
                    onClick={() => handleSubmitAnswer(flag)}
                    disabled={submitAnswerMutation.isPending}
                    className="rounded-lg bg-dark-700 p-3 text-2xl transition-colors hover:bg-dark-600"
                  >
                    {flag}
                  </button>
                ))}
              </div>
            )}

            {gameData.game_type === CONTEST_GAME_TYPES.blitz && (
              <button
                onClick={() => handleSubmitAnswer('blitz')}
                disabled={submitAnswerMutation.isPending}
                className="w-full rounded-lg bg-accent-500 py-4 text-lg font-bold text-on-accent transition-colors hover:bg-accent-600"
              >
                {gameData.game_data.button_text || t('contests.imHere')}
              </button>
            )}

            {(gameData.game_type === CONTEST_GAME_TYPES.cipher ||
              gameData.game_type === CONTEST_GAME_TYPES.emoji ||
              gameData.game_type === CONTEST_GAME_TYPES.anagram) && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const input = e.currentTarget.elements.namedItem('answer') as HTMLInputElement;
                  const answer = sanitizeContestAnswer(input.value);
                  if (answer) handleSubmitAnswer(answer);
                }}
                className="space-y-3"
              >
                <div className="rounded-lg bg-dark-700 p-4 text-center font-mono text-2xl">
                  {gameData.game_data.question || gameData.game_data.letters}
                </div>
                <label htmlFor="contest-answer" className="block text-sm font-medium text-dark-200">
                  {t('contests.enterAnswer')}
                </label>
                <input
                  id="contest-answer"
                  name="answer"
                  type="text"
                  placeholder={t('contests.enterAnswer')}
                  className="w-full rounded-lg border border-dark-600 bg-dark-700 px-4 py-3 focus:border-accent-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={submitAnswerMutation.isPending}
                  className="btn-primary w-full"
                >
                  {t('contests.submit')}
                </button>
              </form>
            )}
          </div>
        )}

        {(result || (gameError && !gameData)) && (
          <Button onClick={handleCloseGame} variant="secondary" fullWidth className="mt-4">
            {t('common.close')}
          </Button>
        )}
      </ResponsiveOverlay>

      {/* Contests List */}
      {error && (
        <p role="alert" className="text-error-400">
          {t('contests.error')}
        </p>
      )}
      {contests && contests.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {contests.map((contest) => (
            <Card key={contest.id} size="md" variants={fadeIn}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="break-words text-lg font-semibold">{contest.name}</h3>
                  {contest.description && (
                    <p className="mt-1 text-sm text-dark-400">{contest.description}</p>
                  )}
                </div>
                <PrizeBadge contest={contest} formatWithCurrency={formatWithCurrency} />
              </div>

              <div className="mt-4">
                {contest.already_played ? (
                  <button disabled className="btn-secondary w-full cursor-not-allowed opacity-50">
                    {t('contests.alreadyPlayed')}
                  </button>
                ) : (
                  <button
                    onClick={(e) => {
                      trigger.current = e.currentTarget;
                      handlePlayContest(contest);
                    }}
                    className="btn-primary w-full"
                  >
                    {t('contests.play')}
                  </button>
                )}
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card variants={fadeIn} size="lg" className="py-12 text-center">
          <GamepadIcon className="h-6 w-6" />
          <p className="mt-4 text-dark-400">{t('contests.noContests')}</p>
        </Card>
      )}
    </PageEntrance>
  );
}
function PrizeBadge({
  contest,
  formatWithCurrency,
}: {
  contest: ContestInfo;
  formatWithCurrency: (rubAmount: number) => string;
}) {
  const { t } = useTranslation();
  const badge = contestPrizeBadge(contest);
  if (!badge) return null;
  const label =
    badge.kind === 'days'
      ? `+${t('contests.days', { count: badge.days })}`
      : badge.kind === 'amount'
        ? `+${formatWithCurrency(badge.kopeks / 100)}`
        : badge.text;
  return (
    <div className="flex min-w-0 max-w-[50%] shrink-0 items-center gap-1 text-accent-400">
      <TrophyIcon className="shrink-0" />
      <span className="break-words text-sm font-medium">{label}</span>
    </div>
  );
}
