import { useEffect } from 'react';
import { Clock, LogIn, RefreshCw, Trash2, X } from 'lucide-react';
import type { MeetingSessionRecord } from '../../shared/protocol';

interface SessionHistoryModalProps {
  open: boolean;
  onClose: () => void;
  isSignedIn: boolean;
  authLoading: boolean;
  onSignIn: () => Promise<void>;
  sessions: MeetingSessionRecord[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onDelete: (id: number) => Promise<void>;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatDuration(startedIso: string, endedIso: string | null): string {
  if (!endedIso) return 'Active';
  const startMs = new Date(startedIso).getTime();
  const endMs = new Date(endedIso).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) return '—';
  const totalSec = Math.floor((endMs - startMs) / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) return `${hours}h ${mins}m`;
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

export function SessionHistoryModal({
  open,
  onClose,
  isSignedIn,
  authLoading,
  onSignIn,
  sessions,
  loading,
  error,
  onRefresh,
  onDelete,
}: SessionHistoryModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-midnight-base/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-history-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl glass-panel shadow-2xl overflow-hidden flex flex-col max-h-[82vh] anim-toast-enter"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-gutter-lg py-gutter-md border-b border-royal-purple/25 flex items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-full bg-electric-violet/25 border border-lavender-glow/35 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4 text-lavender-glow" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="session-history-title"
                className="font-headline font-semibold text-title-md text-milk-white truncate"
              >
                Session History
              </h2>
              <p className="font-body text-label-sm text-lavender-gray truncate">
                Saves only when each meeting started and ended — messages are not stored.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isSignedIn && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                aria-label="Refresh history"
                className="w-8 h-8 rounded-full bg-violet-surface-high/80 text-lavender-gray hover:text-milk-white flex items-center justify-center transition-colors disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close session history"
              className="w-8 h-8 rounded-full bg-violet-surface-high/80 text-lavender-gray hover:text-milk-white flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto convomax-scroll p-gutter-lg">
          {authLoading ? (
            <p className="py-10 text-center font-body text-body-md text-lavender-gray">
              Checking account...
            </p>
          ) : !isSignedIn ? (
            <div className="py-10 flex flex-col items-center text-center gap-4">
              <p className="font-body text-body-md text-lavender-gray max-w-sm">
                Sign in with Google to save and view the start and end times of your meetings.
              </p>
              <button
                type="button"
                onClick={() => void onSignIn()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-br from-electric-violet to-royal-purple text-on-primary font-label font-medium text-label-md cta-glow hover:opacity-95 transition-opacity"
              >
                <LogIn className="w-4 h-4" aria-hidden="true" />
                <span>Sign in with Google</span>
              </button>
            </div>
          ) : error ? (
            <div className="py-10 flex flex-col items-center text-center gap-3">
              <p className="font-body text-body-md text-crimson-end">{error}</p>
              <button
                type="button"
                onClick={onRefresh}
                className="px-4 py-1.5 rounded-full bg-violet-surface-high text-soft-lilac font-label text-label-sm hover:text-milk-white transition-colors"
              >
                Try Again
              </button>
            </div>
          ) : loading && sessions.length === 0 ? (
            <p className="py-10 text-center font-body text-body-md text-lavender-gray">
              Loading your session history...
            </p>
          ) : sessions.length === 0 ? (
            <div className="py-10 text-center flex flex-col items-center gap-1.5">
              <p className="font-label text-label-md text-soft-lilac">No sessions recorded yet</p>
              <p className="font-body text-label-sm text-lavender-gray max-w-sm">
                Join a meeting while signed in and its start and end time will appear here.
              </p>
            </div>
          ) : (
            <div className="flex flex-col divide-y divide-royal-purple/20">
              {sessions.map((item) => (
                <div
                  key={item.id}
                  className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <p className="font-label font-medium text-body-md text-milk-white truncate">
                        {item.title}
                      </p>
                      <span className="font-label text-label-sm text-lavender-gray tabular-nums shrink-0">
                        {item.roomCode}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-0.5 font-body text-label-sm text-lavender-gray tabular-nums">
                      <span>Started: {formatDateTime(item.startedAt)}</span>
                      <span>
                        Ended:{' '}
                        {item.endedAt ? (
                          formatDateTime(item.endedAt)
                        ) : (
                          <span className="text-success">In progress</span>
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-label text-label-sm text-soft-lilac tabular-nums">
                      {formatDuration(item.startedAt, item.endedAt)}
                    </span>
                    <button
                      type="button"
                      onClick={() => void onDelete(item.id)}
                      aria-label={`Remove session ${item.roomCode}`}
                      className="w-7 h-7 rounded-full text-lavender-gray hover:text-crimson-end hover:bg-violet-surface-high/70 flex items-center justify-center transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
