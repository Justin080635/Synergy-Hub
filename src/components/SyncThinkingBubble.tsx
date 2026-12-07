import React, { useEffect, useMemo, useState } from 'react';
import {
  SYNC_PHRASE_INTERVAL_MS,
  SYNC_SLOW_PHRASE,
  SYNC_SLOW_THRESHOLD_MS,
  buildSyncStatusPhraseQueue,
  getNextPhraseIndex,
  resolveSyncThemeKey,
  type SyncThemeKey,
} from '../domain/syncExperience';
import type { UserRole } from '../types/synergy';
import { SyncIcon } from './SyncIcon';

interface SyncThinkingBubbleProps {
  unitId?: string | null;
  role?: UserRole | null;
  question: string;
  /** Optional starting offset so consecutive questions vary their opening phrases */
  cycleSeed?: number;
}

function UnitLoaderGraphic({ themeKey }: { themeKey: SyncThemeKey }) {
  switch (themeKey) {
    case 'console':
      return (
        <svg
          viewBox="0 0 56 36"
          className="w-14 h-9 shrink-0"
          fill="none"
          aria-hidden="true"
          data-sync-loader-art="console"
        >
          {/* Two sliding faders */}
          <line x1="10" y1="6" x2="10" y2="30" stroke="#0A0A0A" strokeOpacity="0.16" strokeWidth="2.4" strokeLinecap="round" />
          <g className="sync-fader-1">
            <rect x="5.5" y="13" width="9" height="5" rx="2.5" fill="#0A0A0A" />
            <line x1="7.5" y1="15.5" x2="12.5" y2="15.5" stroke="#FFC20E" strokeWidth="1.2" strokeLinecap="round" />
          </g>

          <line x1="22" y1="6" x2="22" y2="30" stroke="#0A0A0A" strokeOpacity="0.16" strokeWidth="2.4" strokeLinecap="round" />
          <g className="sync-fader-2">
            <rect x="17.5" y="17" width="9" height="5" rx="2.5" fill="#FFC20E" stroke="#0A0A0A" strokeWidth="1.3" />
          </g>

          {/* Bouncing VU bars */}
          <rect x="32" y="12" width="4" height="18" rx="2" fill="#0A0A0A" className="sync-vu-1" />
          <rect x="38" y="8" width="4" height="22" rx="2" fill="#FFC20E" className="sync-vu-2" />
          <rect x="44" y="13" width="4" height="17" rx="2" fill="#0A0A0A" className="sync-vu-3" />
          <rect x="50" y="10" width="4" height="20" rx="2" fill="#FFC20E" className="sync-vu-4" />
        </svg>
      );

    case 'maintenance-electrical':
      return (
        <svg
          viewBox="0 0 56 36"
          className="w-14 h-9 shrink-0"
          fill="none"
          aria-hidden="true"
          data-sync-loader-art="maintenance-electrical"
        >
          {/* Base circuit trace */}
          <path
            d="M4 24H15L20 12H35L40 24H52"
            stroke="#0A0A0A"
            strokeOpacity="0.18"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Traveling current pulse */}
          <path
            d="M4 24H15L20 12H35L40 24H52"
            stroke="#FFC20E"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="sync-circuit-flow"
          />
          <circle cx="15" cy="24" r="2.2" fill="#0A0A0A" />
          <circle cx="35" cy="12" r="2.2" fill="#0A0A0A" />
          {/* Small spark at node */}
          <g className="sync-spark-flicker" stroke="#0A0A0A" strokeWidth="1.5" strokeLinecap="round">
            <line x1="48" y1="8" x2="48" y2="12" />
            <line x1="44.5" y1="10" x2="47" y2="12" />
            <line x1="51.5" y1="10" x2="49" y2="12" />
            <circle cx="48" cy="14" r="1.7" fill="#FFC20E" stroke="none" />
          </g>
        </svg>
      );

    case 'audio-editing':
      return (
        <svg
          viewBox="0 0 56 36"
          className="w-14 h-9 shrink-0"
          fill="none"
          aria-hidden="true"
          data-sync-loader-art="audio-editing"
        >
          {/* Ghost waveform track */}
          <path
            d="M4 18H10L13 11L17 25L21 9L25 27L29 12L33 24L37 14L41 22L45 18H52"
            stroke="#0A0A0A"
            strokeOpacity="0.16"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Self-drawing active waveform */}
          <path
            d="M4 18H10L13 11L17 25L21 9L25 27L29 12L33 24L37 14L41 22L45 18H52"
            stroke="#0A0A0A"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="sync-wave-draw"
          />
          {/* Sweeping playhead */}
          <g className="sync-playhead-scan">
            <line x1="8" y1="6" x2="8" y2="30" stroke="#FFC20E" strokeWidth="2.2" strokeLinecap="round" />
            <polygon points="5.5,5 10.5,5 8,9" fill="#0A0A0A" />
          </g>
        </svg>
      );

    case 'quality-control':
      return (
        <svg
          viewBox="0 0 56 36"
          className="w-14 h-9 shrink-0"
          fill="none"
          aria-hidden="true"
          data-sync-loader-art="quality-control"
        >
          {/* Scan frame */}
          <rect
            x="4"
            y="5"
            width="48"
            height="26"
            rx="6"
            stroke="#0A0A0A"
            strokeOpacity="0.16"
            strokeWidth="1.6"
          />
          {/* Sweeping yellow scan line */}
          <line
            x1="8"
            y1="8"
            x2="8"
            y2="28"
            stroke="#FFC20E"
            strokeWidth="2.4"
            strokeLinecap="round"
            className="sync-qc-sweep"
          />
          {/* Three ticking checkmarks */}
          <path
            d="M12 18.5L14.5 21L19.5 15.5"
            stroke="#0A0A0A"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="sync-qc-tick-1"
          />
          <path
            d="M24 18.5L26.5 21L31.5 15.5"
            stroke="#0A0A0A"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="sync-qc-tick-2"
          />
          <path
            d="M36 18.5L38.5 21L43.5 15.5"
            stroke="#16A34A"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="sync-qc-tick-3"
          />
        </svg>
      );

    case 'leadership':
    default:
      return (
        <svg
          viewBox="0 0 40 36"
          className="w-10 h-9 shrink-0"
          fill="none"
          aria-hidden="true"
          data-sync-loader-art="leadership"
        >
          {/* Expanding yellow pulse ring around clean black Sync signal pulse */}
          <circle
            cx="20"
            cy="18"
            r="13"
            stroke="#FFC20E"
            strokeWidth="2.2"
            className="sync-ring-pulse"
          />
          <circle cx="20" cy="18" r="10.5" fill="#FFF4CC" stroke="#FFC20E" strokeWidth="1.6" />
          <path
            d="M13.5 18H16.3L18.1 13.5L20.3 22.5L22.1 15.8L23.5 18H26.5"
            stroke="#0A0A0A"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
  }
}

export function SyncThinkingBubble({
  unitId,
  role,
  question,
  cycleSeed = 0,
}: SyncThinkingBubbleProps) {
  const themeKey = resolveSyncThemeKey(unitId, role);
  const phraseQueue = useMemo(
    () => buildSyncStatusPhraseQueue(unitId, role, question, cycleSeed),
    [unitId, role, question, cycleSeed],
  );

  const [phraseIndex, setPhraseIndex] = useState(0);
  const [isSlow, setIsSlow] = useState(false);

  useEffect(() => {
    setPhraseIndex(0);
    setIsSlow(false);

    const slowTimer = window.setTimeout(() => {
      setIsSlow(true);
    }, SYNC_SLOW_THRESHOLD_MS);

    const rotateTimer = window.setInterval(() => {
      setPhraseIndex((prev) => getNextPhraseIndex(prev, phraseQueue.length));
    }, SYNC_PHRASE_INTERVAL_MS);

    return () => {
      window.clearTimeout(slowTimer);
      window.clearInterval(rotateTimer);
    };
  }, [phraseQueue]);

  const currentPhrase = isSlow
    ? SYNC_SLOW_PHRASE
    : (phraseQueue[phraseIndex] ?? phraseQueue[0]);

  return (
    <div
      className="flex items-start gap-2.5"
      role="status"
      aria-live="polite"
      data-sync-thinking-theme={themeKey}
    >
      <SyncIcon unitId={unitId} role={role} size="sm" answering className="mt-0.5" />
      <div className="bg-white/82 backdrop-blur-md border border-white/80 shadow-[0_6px_22px_rgba(10,10,10,0.08)] rounded-2xl rounded-tl-md px-3.5 py-2.5 flex items-center gap-3 min-h-[54px] max-w-[86%]">
        <UnitLoaderGraphic themeKey={themeKey} />
        <div className="min-w-[164px] flex items-center min-h-[24px]">
          <span
            key={currentPhrase}
            data-sync-status-phrase
            className="text-sm font-medium text-[#0A0A0A] leading-snug sync-phrase-fade"
          >
            {currentPhrase}
          </span>
        </div>
      </div>
    </div>
  );
}
