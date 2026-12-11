import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Play,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { Button, Card, Chip } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import type {
  SyncDiagnosticCheckResult,
  SyncDiagnosticReport,
  SyncRequestLogEntry,
} from '../../domain/syncDiagnostics';
import { getRecentClientSyncLogs, runAdminSyncDiagnostics } from '../../lib/syncApi';

function formatMs(val: number | null | undefined): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—';
  return `${Math.round(val)}ms`;
}

export function AdminSyncDiagnosticsPanel() {
  const { profile, firebaseUser, isPreviewMode } = useAuth();
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState<SyncDiagnosticReport | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [showModels, setShowModels] = useState(false);
  const [localLogs, setLocalLogs] = useState<SyncRequestLogEntry[]>(() =>
    getRecentClientSyncLogs(15),
  );

  useEffect(() => {
    setLocalLogs(getRecentClientSyncLogs(15));
  }, [report]);

  // Strict Admin-only guard — never render for HOD, Unit Head, or Member
  if (!profile || profile.role !== 'admin') {
    return null;
  }

  const handleRunChecks = async () => {
    setRunning(true);
    setRunError(null);
    try {
      const next = await runAdminSyncDiagnostics({
        firebaseUser,
        profile,
        isPreviewMode,
      });
      setReport(next);
    } catch (err) {
      setRunError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  };

  const displayedLogs = report?.recentLogs?.length ? report.recentLogs : localLogs;

  const renderCheckDetails = (chk: SyncDiagnosticCheckResult) => {
    if (chk.id === 'b' && Array.isArray(chk.details?.availableModels)) {
      const models = chk.details.availableModels as string[];
      return (
        <div className="pt-2">
          <button
            type="button"
            onClick={() => setShowModels((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-bold text-[#0A0A0A] hover:underline"
          >
            {showModels ? 'Hide' : 'Show'} available models ({models.length})
            {showModels ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
          {showModels && (
            <div className="mt-2 p-2.5 rounded-xl bg-white border border-[#0A0A0A]/10 flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
              {models.map((m) => (
                <code
                  key={m}
                  className={`text-[11px] px-2 py-0.5 rounded-md font-mono ${
                    m === report?.configuredModel
                      ? 'bg-[#FFC20E] text-[#0A0A0A] font-bold'
                      : 'bg-[#FAFAF7] text-[#5C5C5C]'
                  }`}
                >
                  {m}
                </code>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (chk.id === 'c' && chk.details) {
      const cols = (chk.details.browserSdk ?? chk.details.perCollection) as
        | Record<string, { ok: boolean; count?: number; durationMs?: number; error?: string }>
        | undefined;
      if (cols && typeof cols === 'object') {
        return (
          <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
            {Object.entries(cols).map(([name, info]) => (
              <div
                key={name}
                className={`px-2.5 py-1.5 rounded-lg border text-xs ${
                  info.ok
                    ? 'bg-white border-[#16A34A]/25 text-[#0A0A0A]'
                    : 'bg-[#FEF2F2] border-[#DC2626]/30 text-[#991B1B]'
                }`}
              >
                <div className="font-mono font-bold truncate">{name}</div>
                <div className="text-[11px] text-[#5C5C5C] tabular-nums">
                  {info.ok
                    ? `${info.count ?? 0} docs · ${formatMs(info.durationMs)}`
                    : 'Blocked'}
                </div>
              </div>
            ))}
          </div>
        );
      }
    }

    return null;
  };

  return (
    <Card
      data-testid="admin-sync-diagnostics-panel"
      className="space-y-4 border-2 border-[#0A0A0A]/15 bg-[#FAFAF7]"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0A0A0A] text-[#FFC20E] flex items-center justify-center shrink-0">
            <Activity className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-base font-extrabold text-[#0A0A0A]">
                Sync Diagnostics (Temporary · Admin Only)
              </h3>
              <Chip tone="yellow">Remove later</Chip>
            </div>
            <p className="text-xs text-[#5C5C5C] mt-0.5">
              Runs checks (a)–(f) in order: server API key, model list, Firestore rules, JSON
              schema, streaming latency, and error logs.
            </p>
          </div>
        </div>

        <Button
          type="button"
          variant="primary"
          size="md"
          loading={running}
          onClick={() => void handleRunChecks()}
          leftIcon={<Play className="w-4 h-4" aria-hidden="true" />}
          data-testid="run-sync-diagnostics-btn"
        >
          {running ? 'Running checks…' : 'Run checks (a–f)'}
        </Button>
      </div>

      {runError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#DC2626]/30 text-xs text-[#991B1B] flex items-start gap-2"
        >
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1 min-w-0">
            <p className="font-bold">Diagnostic runner error</p>
            <pre className="font-mono text-[11px] whitespace-pre-wrap break-all">{runError}</pre>
          </div>
        </div>
      )}

      {report && (
        <div className="space-y-3" data-testid="sync-diagnostics-results">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5C5C5C] px-1">
            <span>
              Model: <strong className="font-mono text-[#0A0A0A]">{report.configuredModel}</strong>{' '}
              · Thinking:{' '}
              <strong className="font-mono text-[#0A0A0A]">
                {report.configuredThinkingLevel}
              </strong>
            </span>
            <span className="tabular-nums">
              Ran at {new Date(report.ranAt).toLocaleTimeString()} ·{' '}
              <strong className={report.allPassed ? 'text-[#16A34A]' : 'text-[#DC2626]'}>
                {report.checks.filter((c) => c.status === 'pass').length}/{report.checks.length}{' '}
                passed
              </strong>
            </span>
          </div>

          <div className="space-y-2.5">
            {report.checks.map((chk) => {
              const passed = chk.status === 'pass';
              return (
                <div
                  key={chk.id}
                  data-testid={`sync-diag-check-${chk.id}`}
                  className={`p-3.5 rounded-xl border ${
                    passed
                      ? 'bg-white border-[#16A34A]/25'
                      : 'bg-[#FEF2F2]/70 border-[#DC2626]/30'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      {passed ? (
                        <CheckCircle2
                          className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                      ) : (
                        <XCircle
                          className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-[#0A0A0A]">{chk.label}</p>
                        <p className="text-xs text-[#5C5C5C] mt-0.5 leading-relaxed">
                          {chk.summary}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] font-mono text-[#5C5C5C] tabular-nums">
                        {formatMs(chk.durationMs)}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold uppercase tracking-wide ${
                          passed
                            ? 'bg-[#DCFCE7] text-[#166534]'
                            : 'bg-[#FEE2E2] text-[#991B1B]'
                        }`}
                      >
                        {passed ? 'PASS' : 'FAIL'}
                      </span>
                    </div>
                  </div>

                  {chk.errorText && (
                    <pre className="mt-2 p-2.5 rounded-lg bg-[#0A0A0A] text-[#FFE48A] font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-all overflow-x-auto">
                      {chk.errorText}
                    </pre>
                  )}

                  {renderCheckDetails(chk)}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Stage Timing Log Table */}
      <div className="pt-2 border-t border-[#0A0A0A]/10 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#0A0A0A]" aria-hidden="true" />
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A]">
              Recent Sync Stage Timings
            </h4>
          </div>
          <span className="text-[11px] text-[#5C5C5C] tabular-nums">
            {displayedLogs.length} logged
          </span>
        </div>

        {displayedLogs.length === 0 ? (
          <p className="text-xs text-[#5C5C5C]">
            Ask Sync a question or run checks to populate per-stage timings (context fetch, model
            call, parse, render).
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#0A0A0A]/10 bg-white">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#0A0A0A]/8 bg-[#FAFAF7] text-[11px] text-[#5C5C5C]">
                  <th className="py-2 px-3 font-bold">Time</th>
                  <th className="py-2 px-2 font-bold">Mode</th>
                  <th className="py-2 px-2 font-bold">Context</th>
                  <th className="py-2 px-2 font-bold">1st Token</th>
                  <th className="py-2 px-2 font-bold">Model</th>
                  <th className="py-2 px-2 font-bold">Parse</th>
                  <th className="py-2 px-2 font-bold">Render</th>
                  <th className="py-2 px-2 font-bold">Total</th>
                  <th className="py-2 px-3 font-bold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0A0A0A]/6 tabular-nums font-mono text-[11px]">
                {displayedLogs.slice(0, 12).map((entry) => (
                  <tr key={`${entry.source}-${entry.id}`}>
                    <td className="py-1.5 px-3 text-[#5C5C5C] whitespace-nowrap">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="py-1.5 px-2 text-[#0A0A0A] whitespace-nowrap">
                      {entry.source}/{entry.mode}
                    </td>
                    <td className="py-1.5 px-2">{formatMs(entry.timings.contextFetchMs)}</td>
                    <td className="py-1.5 px-2">{formatMs(entry.timings.firstTokenMs)}</td>
                    <td className="py-1.5 px-2">{formatMs(entry.timings.modelCallMs)}</td>
                    <td className="py-1.5 px-2">{formatMs(entry.timings.parseMs)}</td>
                    <td className="py-1.5 px-2">{formatMs(entry.timings.renderMs)}</td>
                    <td className="py-1.5 px-2 font-bold text-[#0A0A0A]">
                      {formatMs(entry.timings.totalMs)}
                    </td>
                    <td className="py-1.5 px-3 whitespace-nowrap">
                      {entry.ok ? (
                        <span className="text-[#16A34A] font-bold">OK</span>
                      ) : (
                        <span
                          className="text-[#DC2626] font-bold"
                          title={entry.errorMessage ?? ''}
                        >
                          {entry.errorType || 'error'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Card>
  );
}
