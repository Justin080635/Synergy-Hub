import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import {
  Bell,
  Camera,
  CameraOff,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  QrCode,
  RefreshCw,
  ScanLine,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  QR_ROTATION_WINDOW_SECONDS,
  buildUpcomingCalendarEvents,
  computeUnitAttendanceSnapshot,
  generateRotatingEventQrPayload,
  parseAndValidateEventQrPayload,
  parseMemberQrPayload,
} from '../../domain/operationsBatchA';
import { CANONICAL_UNIT_SLUGS, getUnitName } from '../../domain/permissions';
import type {
  AttendancePunctuality,
  AttendanceRecord,
  CheckInSession,
  UnitSlug,
  UpcomingCalendarEvent,
  UserProfile,
} from '../../types/synergy';
import { Avatar, BottomSheet, Button, UnitBadge } from '../ui';

export interface QrCheckInModalProps {
  open: boolean;
  onClose: () => void;
  /** 'leader' unlocks Scan mode, Rotating Event QR, and Arrivals/Manual. 'member' opens Event QR scanner. */
  mode: 'leader' | 'member';
  defaultUnitId?: UnitSlug;
  initialTab?: 'scan' | 'event_qr' | 'arrivals';
}

const PUNCTUALITY_STYLES: Record<
  AttendancePunctuality,
  { label: string; badgeClass: string }
> = {
  early: {
    label: 'Early',
    badgeClass: 'bg-[#DCFCE7] text-[#14532D] border border-[#86EFAC]',
  },
  on_time: {
    label: 'On time',
    badgeClass: 'bg-[#FEF9C3] text-[#713F12] border border-[#FDE047]',
  },
  late: {
    label: 'Late',
    badgeClass: 'bg-[#FEE2E2] text-[#991B1B] border border-[#FCA5A5]',
  },
};

const METHOD_LABELS: Record<AttendanceRecord['method'], string> = {
  leader_scan: 'ID QR Scan',
  event_qr: 'Event QR',
  manual: 'Manual',
};

function formatCheckInClock(iso: string): string {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return '';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Africa/Lagos',
    }).format(new Date(parsed));
  } catch {
    return new Date(parsed).toTimeString().slice(0, 5);
  }
}

/**
 * Plays a soft 2-note chime via Web Audio API and triggers a gentle haptic vibration on supported phones.
 */
function playCheckInChimeAndHaptic(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([22, 34, 46]);
    }
  } catch {
    // Ignore unsupported vibration environments
  }

  try {
    const AudioCtx =
      typeof window !== 'undefined'
        ? window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext
        : undefined;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [
      { freq: 880, start: 0, duration: 0.14 },
      { freq: 1174.66, start: 0.11, duration: 0.22 },
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, now + note.start);
      gain.gain.setValueAtTime(0.001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.09, now + note.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.duration + 0.02);
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 600);
  } catch {
    // Ignore autoplay restrictions
  }
}

interface QrCameraScannerProps {
  active: boolean;
  placeholder: string;
  submitLabel: string;
  helperText: string;
  onDecoded: (rawText: string) => void;
  inputTestId?: string;
  submitTestId?: string;
}

function QrCameraScanner({
  active,
  placeholder,
  submitLabel,
  helperText,
  onDecoded,
  inputTestId,
  submitTestId,
}: QrCameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastDecodedRef = useRef<{ value: string; at: number }>({ value: '', at: 0 });
  const [cameraState, setCameraState] = useState<'idle' | 'starting' | 'active' | 'unavailable'>('idle');
  const [cameraNotice, setCameraNotice] = useState<string>('');
  const [manualValue, setManualValue] = useState('');
  const [uploadError, setUploadError] = useState('');

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const emitDecode = useCallback(
    (value: string) => {
      const cleaned = value.trim();
      if (!cleaned) return;
      const now = Date.now();
      if (
        lastDecodedRef.current.value === cleaned &&
        now - lastDecodedRef.current.at < 2500
      ) {
        return;
      }
      lastDecodedRef.current = { value: cleaned, at: now };
      onDecoded(cleaned);
    },
    [onDecoded],
  );

  const startCamera = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraState('unavailable');
      setCameraNotice('Camera access is not available on this browser. Enter or upload a QR code below.');
      return;
    }
    setCameraState('starting');
    setCameraNotice('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setCameraState('active');
    } catch {
      stopCamera();
      setCameraState('unavailable');
      setCameraNotice('Camera permission unavailable. Use the quick code box or upload a QR photo below.');
    }
  }, [stopCamera]);

  useEffect(() => {
    if (!active) {
      stopCamera();
      setCameraState('idle');
      return;
    }
    void startCamera();
    return () => {
      stopCamera();
    };
  }, [active, startCamera, stopCamera]);

  // Continuous QR frame decode loop while camera is live
  useEffect(() => {
    if (!active || cameraState !== 'active') return;
    let cancelled = false;

    const BarcodeDetectorCtor = (
      window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => {
          detect: (source: HTMLVideoElement | HTMLCanvasElement) => Promise<Array<{ rawValue?: string }>>;
        };
      }
    ).BarcodeDetector;

    const detector = BarcodeDetectorCtor
      ? new BarcodeDetectorCtor({ formats: ['qr_code'] })
      : null;

    const timer = window.setInterval(async () => {
      if (cancelled) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2 || video.videoWidth === 0) return;

      try {
        if (detector) {
          const hits = await detector.detect(video);
          const raw = hits.find((h) => h.rawValue)?.rawValue;
          if (raw) {
            emitDecode(raw);
            return;
          }
        }
      } catch {
        // Fallback to jsQR below
      }

      try {
        const width = Math.min(480, video.videoWidth);
        const height = Math.round((video.videoHeight / video.videoWidth) * width);
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(video, 0, 0, width, height);
        const imgData = ctx.getImageData(0, 0, width, height);
        const decoded = jsQR(imgData.data, width, height, {
          inversionAttempts: 'dontInvert',
        });
        if (decoded?.data) {
          emitDecode(decoded.data);
        }
      } catch {
        // Ignore transient decode frame errors
      }
    }, 260);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [active, cameraState, emitDecode]);

  const handleImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploadError('');

    try {
      const bitmapUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const maxDim = 720;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            setUploadError('Could not read image.');
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const result = jsQR(imageData.data, canvas.width, canvas.height);
          if (result?.data) {
            emitDecode(result.data);
          } else {
            setUploadError('No QR code detected in that photo. Try another shot or enter the code.');
          }
        } finally {
          URL.revokeObjectURL(bitmapUrl);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(bitmapUrl);
        setUploadError('Could not load that image file.');
      };
      img.src = bitmapUrl;
    } catch {
      setUploadError('Could not decode QR image.');
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualValue.trim();
    if (!cleaned) return;
    emitDecode(cleaned);
    setManualValue('');
  };

  return (
    <div className="space-y-3">
      {/* Camera Viewfinder */}
      <div className="relative rounded-2xl overflow-hidden bg-[#0A0A0A] border border-black/15 aspect-[4/3] max-h-[240px] w-full flex items-center justify-center">
        <video
          ref={videoRef}
          playsInline
          muted
          className={`w-full h-full object-cover ${cameraState === 'active' ? 'opacity-100' : 'opacity-0'}`}
        />
        <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

        {/* Scanning reticle */}
        {cameraState === 'active' && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="w-44 h-44 rounded-2xl border-2 border-[#FFC20E] shadow-[0_0_0_9999px_rgba(10,10,10,0.42)] relative">
              <span className="absolute -top-0.5 -left-0.5 w-5 h-5 border-t-4 border-l-4 border-[#FFC20E] rounded-tl-lg" />
              <span className="absolute -top-0.5 -right-0.5 w-5 h-5 border-t-4 border-r-4 border-[#FFC20E] rounded-tr-lg" />
              <span className="absolute -bottom-0.5 -left-0.5 w-5 h-5 border-b-4 border-l-4 border-[#FFC20E] rounded-bl-lg" />
              <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 border-b-4 border-r-4 border-[#FFC20E] rounded-br-lg" />
            </div>
            <span className="absolute bottom-3 px-3 py-1 rounded-full bg-black/75 text-[#FFC20E] text-[11px] font-bold inline-flex items-center gap-1.5">
              <ScanLine className="w-3.5 h-3.5" aria-hidden="true" />
              Point camera at QR code
            </span>
          </div>
        )}

        {cameraState !== 'active' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center gap-2.5">
            <div className="w-11 h-11 rounded-2xl bg-white/10 text-[#FFC20E] flex items-center justify-center">
              {cameraState === 'unavailable' ? (
                <CameraOff className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Camera className="w-5 h-5" aria-hidden="true" />
              )}
            </div>
            <p className="text-xs font-semibold text-white/85 max-w-xs leading-relaxed">
              {cameraState === 'starting'
                ? 'Starting phone camera…'
                : cameraNotice || 'Ready to scan QR codes with your camera.'}
            </p>
            {cameraState === 'unavailable' && (
              <button
                type="button"
                onClick={() => void startCamera()}
                className="px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold transition-colors"
              >
                Retry camera
              </button>
            )}
          </div>
        )}
      </div>

      {/* Fallback manual code input + QR photo upload */}
      <form onSubmit={handleManualSubmit} className="space-y-2">
        <label className="block text-[11px] font-bold uppercase tracking-wider text-[#5C5C5C]">
          {helperText}
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={manualValue}
            onChange={(e) => setManualValue(e.target.value)}
            placeholder={placeholder}
            data-testid={inputTestId}
            className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-black/15 text-sm font-semibold text-[#0A0A0A] placeholder:text-[#8A8A8A] focus:outline-none focus:border-[#0A0A0A]"
          />
          <Button
            type="submit"
            variant="primary"
            size="md"
            disabled={!manualValue.trim()}
            data-testid={submitTestId}
          >
            {submitLabel}
          </Button>
        </div>
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <label className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A0A0A] cursor-pointer hover:underline">
            <Upload className="w-3.5 h-3.5 text-[#5C5C5C]" aria-hidden="true" />
            <span>Scan from saved QR image</span>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => void handleImageUpload(e)}
              className="hidden"
            />
          </label>
          {uploadError && (
            <span className="text-[11px] font-semibold text-[#B91C1C]">{uploadError}</span>
          )}
        </div>
      </form>
    </div>
  );
}

export function QrCheckInModal({
  open,
  onClose,
  mode,
  defaultUnitId,
  initialTab = 'scan',
}: QrCheckInModalProps) {
  const {
    profile,
    units,
    services,
    directory,
    rosterEntries,
    checkInSessions,
    attendanceRecords,
    previewNowOverrideMs,
    startOrGetCheckInSession,
    recordAttendanceCheckIn,
    nudgeMissingMember,
  } = useAuth();

  const effectiveNow = useMemo(
    () => new Date(previewNowOverrideMs ?? Date.now()),
    [previewNowOverrideMs],
  );

  const upcomingEvents = useMemo(
    () => buildUpcomingCalendarEvents(services, effectiveNow, 2),
    [services, effectiveNow],
  );

  const [leaderTab, setLeaderTab] = useState<'scan' | 'event_qr' | 'arrivals'>(initialTab);
  const [selectedUnit, setSelectedUnit] = useState<UnitSlug>(
    defaultUnitId || (profile?.unitId as UnitSlug) || 'console',
  );
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [activeSession, setActiveSession] = useState<CheckInSession | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [nowTickMs, setNowTickMs] = useState<number>(() => Date.now());
  const [copiedPayload, setCopiedPayload] = useState(false);

  const [lastConfirmation, setLastConfirmation] = useState<{
    record: AttendanceRecord;
    alreadyCheckedIn?: boolean;
  } | null>(null);
  const [scanError, setScanError] = useState<string>('');
  const [nudgedUids, setNudgedUids] = useState<Record<string, boolean>>({});
  const [manualBusyUid, setManualBusyUid] = useState<string>('');

  const canSwitchUnits = profile?.role === 'hod' || profile?.role === 'admin';

  // Reset tab & default unit when opening
  useEffect(() => {
    if (!open) return;
    setLeaderTab(initialTab);
    setScanError('');
    setLastConfirmation(null);
    if (defaultUnitId) {
      setSelectedUnit(defaultUnitId);
    } else if (profile?.unitId) {
      setSelectedUnit(profile.unitId as UnitSlug);
    }
  }, [open, initialTab, defaultUnitId, profile?.unitId]);

  // Pick initial event (prefer matching an existing active check-in session)
  useEffect(() => {
    if (!open || upcomingEvents.length === 0) return;
    if (selectedEventId && upcomingEvents.some((e) => e.id === selectedEventId)) {
      return;
    }
    const activeMatching = checkInSessions.find(
      (s) =>
        s.isActive &&
        (s.unitScope === 'all' || s.unitScope === selectedUnit),
    );
    if (activeMatching) {
      const matched = upcomingEvents.find(
        (ev) =>
          ev.date === activeMatching.eventDate &&
          ev.eventType === activeMatching.eventType,
      );
      if (matched) {
        setSelectedEventId(matched.id);
        return;
      }
    }
    setSelectedEventId(upcomingEvents[0].id);
  }, [open, upcomingEvents, selectedEventId, checkInSessions, selectedUnit]);

  const selectedEvent: UpcomingCalendarEvent | null = useMemo(() => {
    if (upcomingEvents.length === 0) return null;
    return (
      upcomingEvents.find((ev) => ev.id === selectedEventId) ?? upcomingEvents[0]
    );
  }, [upcomingEvents, selectedEventId]);

  // Ensure an active CheckInSession exists whenever leader views Event QR or Scan mode
  useEffect(() => {
    if (!open || mode !== 'leader' || !selectedEvent) return;
    let cancelled = false;
    const scope = canSwitchUnits ? selectedUnit : ((profile?.unitId || selectedUnit) as UnitSlug);

    // Check existing session first to avoid redundant writes
    const existing = checkInSessions.find(
      (s) =>
        s.isActive &&
        (s.unitScope === scope || s.unitScope === 'all') &&
        s.eventDate === selectedEvent.date &&
        s.eventType === selectedEvent.eventType &&
        s.serviceName.toLowerCase() === selectedEvent.serviceName.toLowerCase(),
    );
    if (existing) {
      setActiveSession(existing);
      return;
    }

    if (leaderTab === 'event_qr') {
      void startOrGetCheckInSession({
        unitScope: scope,
        serviceName: selectedEvent.serviceName,
        eventType: selectedEvent.eventType,
        eventDate: selectedEvent.date,
        setupTime: selectedEvent.setupTime,
      }).then((sess) => {
        if (!cancelled && sess) setActiveSession(sess);
      });
    }

    return () => {
      cancelled = true;
    };
  }, [
    open,
    mode,
    leaderTab,
    selectedEvent,
    selectedUnit,
    canSwitchUnits,
    profile?.unitId,
    checkInSessions,
    startOrGetCheckInSession,
  ]);

  // 1-second ticker for rotating Event QR
  useEffect(() => {
    if (!open || mode !== 'leader' || leaderTab !== 'event_qr') return;
    setNowTickMs(Date.now());
    const id = window.setInterval(() => setNowTickMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [open, mode, leaderTab]);

  const rotatingQr = useMemo(() => {
    if (!activeSession) return null;
    return generateRotatingEventQrPayload(activeSession, nowTickMs);
  }, [activeSession, nowTickMs]);

  useEffect(() => {
    if (!rotatingQr?.payload || !open || mode !== 'leader' || leaderTab !== 'event_qr') {
      return;
    }
    let cancelled = false;
    void QRCode.toDataURL(rotatingQr.payload, {
      width: 240,
      margin: 2,
      color: { dark: '#0A0A0A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [rotatingQr?.payload, open, mode, leaderTab]);

  const effectiveUnitScope: UnitSlug = canSwitchUnits
    ? selectedUnit
    : ((profile?.unitId as UnitSlug) || selectedUnit);

  const unitSnapshot = useMemo(() => {
    if (!selectedEvent) return null;
    return computeUnitAttendanceSnapshot({
      unitId: effectiveUnitScope,
      eventDate: selectedEvent.date,
      serviceName: selectedEvent.serviceName,
      eventType: selectedEvent.eventType,
      members: directory,
      rosterEntries,
      attendanceRecords,
    });
  }, [selectedEvent, effectiveUnitScope, directory, rosterEntries, attendanceRecords]);

  // Leader scanning a member's ID QR code
  const handleLeaderScanMemberQr = useCallback(
    async (raw: string) => {
      setScanError('');
      if (!selectedEvent) {
        setScanError('Select an event before scanning.');
        return;
      }
      const memberCode = parseMemberQrPayload(raw);
      if (!memberCode) {
        setScanError('Unrecognized member ID QR. Scan a Synergy Hub ID card (DCN-...).');
        return;
      }

      const member = directory.find(
        (m) => (m.memberCode ?? '').toUpperCase() === memberCode.toUpperCase(),
      );
      if (!member) {
        setScanError(`No active member found with ID ${memberCode}.`);
        return;
      }

      if (!canSwitchUnits && profile?.unitId && member.unitId !== profile.unitId) {
        setScanError(
          `${member.displayName} belongs to ${getUnitName(member.unitId, units)}. Only their Unit Head or HOD can check them in.`,
        );
        return;
      }

      const session =
        activeSession ||
        (await startOrGetCheckInSession({
          unitScope: effectiveUnitScope,
          serviceName: selectedEvent.serviceName,
          eventType: selectedEvent.eventType,
          eventDate: selectedEvent.date,
          setupTime: selectedEvent.setupTime,
        }));

      const result = await recordAttendanceCheckIn({
        member,
        sessionId: session?.id || `scan_${selectedEvent.date}`,
        serviceName: selectedEvent.serviceName,
        eventType: selectedEvent.eventType,
        eventDate: selectedEvent.date,
        setupTime: selectedEvent.setupTime,
        method: 'leader_scan',
      });

      if (!result.ok || !result.record) {
        setScanError(result.error || 'Could not record check-in.');
        return;
      }

      playCheckInChimeAndHaptic();
      setLastConfirmation({
        record: result.record,
        alreadyCheckedIn: result.alreadyCheckedIn,
      });
    },
    [
      selectedEvent,
      directory,
      canSwitchUnits,
      profile?.unitId,
      units,
      activeSession,
      startOrGetCheckInSession,
      effectiveUnitScope,
      recordAttendanceCheckIn,
    ],
  );

  // Member scanning a leader's rotating Event QR
  const handleMemberScanEventQr = useCallback(
    async (raw: string) => {
      setScanError('');
      if (!profile) return;

      const validation = parseAndValidateEventQrPayload(raw, checkInSessions);
      if (!validation.valid || !validation.session) {
        setScanError(validation.error || 'Could not verify that event QR code.');
        return;
      }

      const sess = validation.session;
      if (
        sess.unitScope !== 'all' &&
        profile.unitId &&
        sess.unitScope !== profile.unitId
      ) {
        setScanError(
          `This event QR is scoped to ${getUnitName(sess.unitScope, units)}. Scan your own unit's QR or a department-wide QR.`,
        );
        return;
      }

      const result = await recordAttendanceCheckIn({
        member: profile,
        sessionId: sess.id,
        serviceName: sess.serviceName,
        eventType: sess.eventType,
        eventDate: sess.eventDate,
        setupTime: sess.setupTime,
        method: 'event_qr',
      });

      if (!result.ok || !result.record) {
        setScanError(result.error || 'Could not complete check-in.');
        return;
      }

      playCheckInChimeAndHaptic();
      setLastConfirmation({
        record: result.record,
        alreadyCheckedIn: result.alreadyCheckedIn,
      });
    },
    [profile, checkInSessions, units, recordAttendanceCheckIn],
  );

  const handleManualCheckIn = async (member: UserProfile) => {
    if (!selectedEvent) return;
    setManualBusyUid(member.uid);
    setScanError('');
    try {
      const result = await recordAttendanceCheckIn({
        member,
        sessionId: activeSession?.id || `manual_${selectedEvent.date}`,
        serviceName: selectedEvent.serviceName,
        eventType: selectedEvent.eventType,
        eventDate: selectedEvent.date,
        setupTime: selectedEvent.setupTime,
        method: 'manual',
      });
      if (result.ok && result.record) {
        playCheckInChimeAndHaptic();
        setLastConfirmation({
          record: result.record,
          alreadyCheckedIn: result.alreadyCheckedIn,
        });
      } else {
        setScanError(result.error || 'Manual check-in failed.');
      }
    } finally {
      setManualBusyUid('');
    }
  };

  const handleNudge = async (member: UserProfile) => {
    if (!selectedEvent) return;
    const ok = await nudgeMissingMember({
      member,
      serviceName: selectedEvent.serviceName,
      setupTime: selectedEvent.setupTime,
    });
    if (ok) {
      setNudgedUids((prev) => ({ ...prev, [member.uid]: true }));
    }
  };

  const handleCopyPayload = async () => {
    if (!rotatingQr) return;
    try {
      await navigator.clipboard?.writeText(rotatingQr.payload);
      setCopiedPayload(true);
      window.setTimeout(() => setCopiedPayload(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const confirmationStyle = lastConfirmation
    ? PUNCTUALITY_STYLES[lastConfirmation.record.punctuality]
    : null;

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      size="lg"
      icon={<QrCode className="w-5 h-5" aria-hidden="true" />}
      title={mode === 'leader' ? 'QR Check-In' : 'Scan to Check In'}
      subtitle={
        mode === 'leader'
          ? 'Scan member ID cards, show a rotating event QR, or track live arrivals.'
          : 'Scan the rotating event QR shown by your Unit Head or HOD.'
      }
    >
      <div className="space-y-4">
        {/* Green Check-In Confirmation Banner */}
        {lastConfirmation && confirmationStyle && (
          <div
            data-testid="checkin-green-confirmation"
            className="rounded-2xl bg-[#ECFDF5] border-2 border-[#10B981] p-4 shadow-xs"
          >
            <div className="flex items-start gap-3">
              <Avatar
                name={lastConfirmation.record.memberName}
                src={lastConfirmation.record.memberPhotoURL}
                size="md"
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 text-[#065F46]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="text-xs font-extrabold uppercase tracking-wider">
                    {lastConfirmation.alreadyCheckedIn
                      ? 'Already Checked In'
                      : 'Checked In'}
                  </span>
                </div>
                <p className="text-base font-extrabold text-[#0A0A0A] truncate mt-0.5">
                  {lastConfirmation.record.memberName}
                </p>
                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                  <UnitBadge
                    unitId={lastConfirmation.record.unitId}
                    label={getUnitName(lastConfirmation.record.unitId, units)}
                  />
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${confirmationStyle.badgeClass}`}
                  >
                    {confirmationStyle.label}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-white text-[#065F46] border border-[#A7F3D0] text-[11px] font-semibold tabular-nums">
                    {formatCheckInClock(lastConfirmation.record.checkedInAtIso)} ·{' '}
                    {METHOD_LABELS[lastConfirmation.record.method]}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLastConfirmation(null)}
                className="text-xs font-bold text-[#065F46] hover:underline shrink-0"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {/* Inline Error Notice */}
        {scanError && (
          <div
            role="alert"
            className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs font-semibold text-[#991B1B]"
          >
            {scanError}
          </div>
        )}

        {mode === 'member' ? (
          <div className="space-y-4">
            <QrCameraScanner
              active={open && mode === 'member'}
              placeholder="Paste event QR or short code (e.g. CON1-AB12CD)"
              submitLabel="Check in"
              helperText="Or enter the rotating short code shown on your leader's screen"
              onDecoded={(raw) => void handleMemberScanEventQr(raw)}
              inputTestId="member-event-qr-input"
              submitTestId="member-event-qr-submit"
            />

            {checkInSessions.filter((s) => s.isActive).length > 0 && (
              <div className="rounded-xl bg-[#FAF9F5] border border-black/8 p-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#5C5C5C]">
                  Active Check-In Sessions Now
                </p>
                <ul className="mt-1.5 space-y-1">
                  {checkInSessions
                    .filter(
                      (s) =>
                        s.isActive &&
                        (s.unitScope === 'all' || s.unitScope === profile?.unitId),
                    )
                    .map((s) => (
                      <li
                        key={s.id}
                        className="flex items-center justify-between text-xs font-semibold text-[#0A0A0A]"
                      >
                        <span className="truncate">
                          {s.serviceName} ({s.eventDate})
                        </span>
                        <span className="text-[11px] font-bold text-[#5C5C5C] tabular-nums shrink-0 ml-2">
                          Setup {s.setupTime}
                        </span>
                      </li>
                    ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          /* Leader Mode */
          <div className="space-y-4">
            {/* Event & Unit Selectors */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="block">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-[#5C5C5C] mb-1">
                  Event
                </span>
                <select
                  value={selectedEvent?.id ?? ''}
                  onChange={(e) => setSelectedEventId(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-black/15 text-xs font-bold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                >
                  {upcomingEvents.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.serviceName} · {ev.date} (Setup {ev.setupTime})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-[#5C5C5C] mb-1">
                  Unit
                </span>
                {canSwitchUnits ? (
                  <select
                    value={selectedUnit}
                    onChange={(e) => setSelectedUnit(e.target.value as UnitSlug)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-black/15 text-xs font-bold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                  >
                    {CANONICAL_UNIT_SLUGS.map((slug) => (
                      <option key={slug} value={slug}>
                        {getUnitName(slug, units)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="min-h-[42px] px-3 rounded-xl bg-[#FAF9F5] border border-black/10 flex items-center text-xs font-bold text-[#0A0A0A]">
                    {getUnitName(effectiveUnitScope, units)}
                  </div>
                )}
              </label>
            </div>

            {/* Mode Switcher */}
            <div
              role="tablist"
              aria-label="Check-in mode"
              className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#F2F2EC]"
            >
              {[
                { id: 'scan' as const, label: 'Scan mode', icon: ScanLine },
                { id: 'event_qr' as const, label: 'Event QR', icon: QrCode },
                {
                  id: 'arrivals' as const,
                  label: `Arrivals (${unitSnapshot?.arrivedCount ?? 0})`,
                  icon: Users,
                },
              ].map((tab) => {
                const Icon = tab.icon;
                const isActive = leaderTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    data-testid={`checkin-tab-${tab.id}`}
                    onClick={() => {
                      setLeaderTab(tab.id);
                      setScanError('');
                      if (tab.id === 'event_qr') setLastConfirmation(null);
                    }}
                    className={`min-h-[40px] px-2 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                      isActive
                        ? 'bg-[#0A0A0A] text-[#FFC20E] shadow-xs'
                        : 'text-[#5C5C5C] hover:text-[#0A0A0A]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Tab 1: Scan Mode */}
            {leaderTab === 'scan' && (
              <QrCameraScanner
                active={open && mode === 'leader' && leaderTab === 'scan'}
                placeholder="e.g. DCN-CON108 or /verify/DCN-CON108"
                submitLabel="Check in"
                helperText="Or type / paste a member's ID code (DCN-...)"
                onDecoded={(raw) => void handleLeaderScanMemberQr(raw)}
                inputTestId="leader-member-qr-input"
                submitTestId="leader-member-qr-submit"
              />
            )}

            {/* Tab 2: Rotating Event QR */}
            {leaderTab === 'event_qr' && (
              <div
                className="rounded-2xl bg-white border border-black/10 p-5 text-center space-y-3.5"
                data-testid="event-qr-panel"
              >
                <div className="space-y-0.5">
                  <p className="text-sm font-extrabold text-[#0A0A0A]">
                    {selectedEvent?.serviceName}
                  </p>
                  <p className="text-xs font-medium text-[#5C5C5C]">
                    {getUnitName(effectiveUnitScope, units)} · Setup {selectedEvent?.setupTime}
                  </p>
                </div>

                <div className="inline-flex items-center justify-center p-3 rounded-2xl bg-white border-2 border-[#0A0A0A] shadow-sm">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt="Rotating Event Check-In QR Code"
                      className="w-52 h-52 object-contain"
                      data-testid="event-qr-image"
                    />
                  ) : (
                    <div className="w-52 h-52 flex items-center justify-center text-xs font-semibold text-[#5C5C5C]">
                      Generating QR…
                    </div>
                  )}
                </div>

                {rotatingQr && (
                  <div className="space-y-2 max-w-xs mx-auto">
                    <div className="flex items-center justify-between text-xs font-bold text-[#0A0A0A] tabular-nums">
                      <span className="inline-flex items-center gap-1.5 text-[#5C5C5C]">
                        <RefreshCw className="w-3.5 h-3.5 text-[#0A0A0A]" aria-hidden="true" />
                        Rotates in {rotatingQr.secondsRemaining}s
                      </span>
                      <span
                        className="font-mono bg-[#FFF4CC] text-[#0A0A0A] px-2.5 py-0.5 rounded-md border border-[#FFC20E]/60"
                        data-testid="event-qr-short-code"
                      >
                        {rotatingQr.shortCode}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#F2F2EC] overflow-hidden">
                      <div
                        className="h-full bg-[#FFC20E] transition-all duration-500"
                        style={{
                          width: `${Math.max(
                            4,
                            Math.round(
                              (rotatingQr.secondsRemaining / QR_ROTATION_WINDOW_SECONDS) * 100,
                            ),
                          )}%`,
                        }}
                      />
                    </div>
                    <div className="pt-1 flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyPayload()}
                        data-testid="copy-event-qr-payload"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FAF9F5] border border-black/10 hover:border-black/25 text-xs font-bold text-[#0A0A0A] transition-colors"
                      >
                        {copiedPayload ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#059669]" aria-hidden="true" />
                            Copied code
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            Copy live QR code
                          </>
                        )}
                      </button>
                    </div>
                    <p
                      className="sr-only"
                      data-testid="event-qr-raw-payload"
                    >
                      {rotatingQr.payload}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Tab 3: Live Arrivals & Manual Check-In Fallback */}
            {leaderTab === 'arrivals' && unitSnapshot && (
              <div className="space-y-4" data-testid="live-arrivals-panel">
                {/* Summary Strip */}
                <div className="grid grid-cols-4 gap-2">
                  <div className="rounded-xl bg-[#0A0A0A] text-white p-2.5 text-center">
                    <p className="text-lg font-extrabold tabular-nums text-[#FFC20E]">
                      {unitSnapshot.arrivedCount}/{unitSnapshot.expectedCount}
                    </p>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-white/75">
                      Arrived
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] p-2.5 text-center">
                    <p className="text-lg font-extrabold tabular-nums text-[#065F46]">
                      {unitSnapshot.earlyCount}
                    </p>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#065F46]">
                      Early
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#FEF9C3] border border-[#FDE047] p-2.5 text-center">
                    <p className="text-lg font-extrabold tabular-nums text-[#713F12]">
                      {unitSnapshot.onTimeCount}
                    </p>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#713F12]">
                      On time
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#FEE2E2] border border-[#FCA5A5] p-2.5 text-center">
                    <p className="text-lg font-extrabold tabular-nums text-[#991B1B]">
                      {unitSnapshot.lateCount}
                    </p>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#991B1B]">
                      Late
                    </p>
                  </div>
                </div>

                {/* Live Arrived List */}
                <div className="space-y-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A]">
                    Checked In ({unitSnapshot.arrived.length})
                  </h3>
                  {unitSnapshot.arrived.length === 0 ? (
                    <p className="text-xs font-medium text-[#5C5C5C] rounded-xl bg-[#FAF9F5] border border-black/8 p-3">
                      No check-ins recorded for this event yet.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {unitSnapshot.arrived.map((rec) => {
                        const pStyle = PUNCTUALITY_STYLES[rec.punctuality];
                        return (
                          <div
                            key={rec.id}
                            className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-white border border-black/8"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Avatar
                                name={rec.memberName}
                                src={rec.memberPhotoURL}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-extrabold text-[#0A0A0A] truncate">
                                  {rec.memberName}
                                </p>
                                <p className="text-[11px] font-medium text-[#5C5C5C] tabular-nums inline-flex items-center gap-1">
                                  <Clock className="w-3 h-3" aria-hidden="true" />
                                  {formatCheckInClock(rec.checkedInAtIso)} · {METHOD_LABELS[rec.method]}
                                </p>
                              </div>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${pStyle.badgeClass}`}
                            >
                              {pStyle.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Still Missing + Nudge + Manual Fallback */}
                <div className="space-y-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A]">
                    Still Missing ({unitSnapshot.missing.length})
                  </h3>
                  {unitSnapshot.missing.length === 0 ? (
                    <p className="text-xs font-semibold text-[#065F46] rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] p-3">
                      Everyone confirmed in this unit has checked in.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {unitSnapshot.missing.map((member) => {
                        const isNudged = Boolean(nudgedUids[member.uid]);
                        const isBusy = manualBusyUid === member.uid;
                        return (
                          <div
                            key={member.uid}
                            className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-[#FAF9F5] border border-black/10"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Avatar
                                name={member.displayName}
                                src={member.photoURL}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-extrabold text-[#0A0A0A] truncate">
                                  {member.displayName}
                                </p>
                                <p className="text-[11px] font-medium text-[#5C5C5C] font-mono">
                                  {member.memberCode || 'No ID code'}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => void handleNudge(member)}
                                disabled={isNudged}
                                data-testid={`nudge-member-${member.uid}`}
                                className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-colors ${
                                  isNudged
                                    ? 'bg-[#DCFCE7] text-[#14532D]'
                                    : 'bg-white border border-black/15 text-[#0A0A0A] hover:bg-[#FFF4CC]'
                                }`}
                              >
                                <Bell className="w-3 h-3" aria-hidden="true" />
                                {isNudged ? 'Nudged' : 'Nudge'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleManualCheckIn(member)}
                                disabled={isBusy}
                                data-testid={`manual-checkin-${member.uid}`}
                                className="min-h-[34px] px-2.5 rounded-lg bg-[#0A0A0A] text-[#FFC20E] hover:bg-black/85 text-[11px] font-bold inline-flex items-center gap-1 transition-colors disabled:opacity-50"
                              >
                                <UserCheck className="w-3 h-3" aria-hidden="true" />
                                {isBusy ? 'Saving…' : 'Check in'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
