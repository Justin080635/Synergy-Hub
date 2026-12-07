import React, { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { ArrowLeft, CheckCircle2, Clock, ShieldCheck } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { Button, Card, UnitBadge } from '../components/ui';
import { loadLocalMemberVerification } from '../domain/onboarding';
import { getUnitName } from '../domain/permissions';
import { db } from '../lib/firebase';
import type { AssignableUnitId, MemberVerificationRecord } from '../types/synergy';

interface VerifyMemberViewProps {
  memberCode: string;
  onGoHome: () => void;
}

interface ResolvedVerification {
  memberCode: string;
  displayName: string;
  unitId: AssignableUnitId;
  unitName: string;
  status: 'active' | 'pending';
}

/**
 * Public zero-PII QR verification page (/verify/:memberCode).
 * Displays ONLY name, unit, member number, and active/pending status — never email, phone, or notes.
 */
export function VerifyMemberView({ memberCode, onGoHome }: VerifyMemberViewProps) {
  const normalizedCode = memberCode.trim().toUpperCase();
  const [loading, setLoading] = useState(true);
  const [record, setRecord] = useState<ResolvedVerification | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const snap = await getDoc(doc(db, 'memberVerifications', normalizedCode));
        if (active && snap.exists()) {
          const data = snap.data() as MemberVerificationRecord;
          setRecord({
            memberCode: (data.memberCode || normalizedCode).toUpperCase(),
            displayName: data.displayName || 'Team Member',
            unitId: (data.unitId || '') as AssignableUnitId,
            unitName: data.unitName || getUnitName(data.unitId),
            status: data.status === 'active' ? 'active' : 'pending',
          });
          setLoading(false);
          return;
        }
      } catch {
        // Fallback to offline/preview verification record below
      }

      const local = loadLocalMemberVerification(normalizedCode);
      if (active) {
        if (local) {
          setRecord({
            memberCode: local.memberCode,
            displayName: local.displayName,
            unitId: local.unitId,
            unitName: local.unitName,
            status: local.status,
          });
        } else {
          setRecord(null);
        }
        setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [normalizedCode]);

  const isActive = record?.status === 'active';

  return (
    <div
      className="min-h-screen bg-[#0A0A0A] text-white flex flex-col items-center justify-center px-4 py-10 relative overflow-hidden"
      data-testid="verify-member-page"
    >
      {/* Subtle yellow ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[480px] h-[480px] rounded-full bg-[#FFC20E]/14 blur-[120px]"
      />

      <div className="relative z-10 w-full max-w-md space-y-6">
        <div className="flex items-center justify-center gap-3">
          <BrandMark size="md" inverted />
          <div>
            <p className="text-base font-extrabold tracking-tight text-white leading-tight">
              Synergy Hub
            </p>
            <p className="text-xs font-medium text-white/60">
              Disciples Christian Network · Technical Team
            </p>
          </div>
        </div>

        <Card padding="lg" className="!bg-white text-[#0A0A0A] space-y-5">
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#0A0A0A]/[0.08]">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0A0A0A]">
              <ShieldCheck className="w-4 h-4 text-[#0A0A0A]" aria-hidden="true" />
              Member Verification
            </span>
            <span className="font-mono text-xs font-bold text-[#5C5C5C] tabular-nums">
              {normalizedCode}
            </span>
          </div>

          {loading ? (
            <div className="py-8 space-y-3">
              <div className="h-7 w-40 mx-auto rounded-full skeleton-shimmer" />
              <div className="h-8 w-56 mx-auto rounded-xl skeleton-shimmer" />
              <div className="h-5 w-36 mx-auto rounded-full skeleton-shimmer" />
            </div>
          ) : record ? (
            <div className="text-center space-y-4 py-2">
              <div className="flex justify-center">
                <span
                  data-testid="verify-member-status"
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-extrabold ${
                    isActive
                      ? 'bg-[#DCFCE7] text-[#14532D]'
                      : 'bg-[#FFF4CC] text-[#0A0A0A] border border-[#FFC20E]'
                  }`}
                >
                  {isActive ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      Active member
                    </>
                  ) : (
                    <>
                      <Clock className="w-4 h-4" aria-hidden="true" />
                      Pending unit confirmation
                    </>
                  )}
                </span>
              </div>

              <div className="space-y-2">
                <h1 className="text-2xl font-extrabold tracking-tight text-[#0A0A0A]">
                  {record.displayName}
                </h1>
                <div className="flex justify-center">
                  <UnitBadge
                    unitId={record.unitId}
                    label={record.unitName}
                    size="md"
                  />
                </div>
              </div>

              <div className="rounded-2xl bg-[#FAFAF7] border border-[#0A0A0A]/[0.06] px-4 py-3.5 space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#5C5C5C]">
                  Member Number
                </p>
                <p className="text-xl font-extrabold font-mono tabular-nums text-[#0A0A0A]">
                  {record.memberCode}
                </p>
              </div>

              <p className="text-xs text-[#5C5C5C] leading-relaxed">
                Verified credential for Disciples Christian Network, Technical Team.
                Private contact details are never shown on this page.
              </p>
            </div>
          ) : (
            <div className="text-center py-6 space-y-2">
              <p className="text-base font-extrabold text-[#0A0A0A]">
                Member credential not found
              </p>
              <p className="text-xs text-[#5C5C5C] leading-relaxed">
                No Technical Team credential matches{' '}
                <span className="font-mono font-bold text-[#0A0A0A]">{normalizedCode}</span>.
                Ask the member to refresh their ID card in Synergy Hub.
              </p>
            </div>
          )}
        </Card>

        <div className="flex justify-center">
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={onGoHome}
            className="!text-white/75 hover:!text-white hover:!bg-white/10"
            leftIcon={<ArrowLeft className="w-4 h-4" aria-hidden="true" />}
          >
            Back to Synergy Hub
          </Button>
        </div>
      </div>
    </div>
  );
}
