import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import {
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  ImageDown,
  WifiOff,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import {
  Avatar,
  Button,
  UnitBadge,
  UnitHeroMotif,
  getInitials,
} from './ui';
import {
  buildMemberVerificationUrl,
  loadIdCardOfflineSnapshot,
  saveIdCardOfflineSnapshot,
  saveLocalMemberVerification,
} from '../domain/onboarding';
import { ROLE_LABELS } from '../domain/permissions';
import { getUnitTheme } from '../domain/unitThemes';
import type { AssignableUnitId, UserRole } from '../types/synergy';

export interface MemberIdCardProps {
  uid: string;
  displayName: string;
  photoURL?: string;
  memberCode: string;
  unitId: AssignableUnitId;
  unitName: string;
  role: UserRole;
  unitConfirmed?: boolean;
  showDownload?: boolean;
  compact?: boolean;
  onChangePhoto?: (photoDataUrl: string) => void | Promise<void>;
  className?: string;
}

const CARD_WIDTH = 1080;
const CARD_HEIGHT = 1620;

const UNIT_ACCENT_HEX: Record<string, string> = {
  console: '#FFC20E',
  'maintenance-electrical': '#F59E0B',
  'audio-editing': '#FACC15',
  'quality-control': '#EAB308',
};

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (!src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function compressAvatarUpload(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read photo file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const size = 400;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve('');
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.88));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function drawUnitMotifOnCanvas(
  ctx: CanvasRenderingContext2D,
  unitId: string,
  accent: string,
) {
  ctx.save();
  ctx.strokeStyle = accent;
  ctx.fillStyle = accent;

  if (unitId === 'console') {
    // Faders and level bars across the upper-right
    const bars = [56, 94, 72, 118, 84, 62];
    bars.forEach((h, i) => {
      ctx.globalAlpha = 0.16;
      drawRoundedRect(ctx, 740 + i * 44, 240 - h, 24, h, 10);
      ctx.fill();
    });
    for (let i = 0; i < 3; i++) {
      const fx = 766 + i * 86;
      ctx.globalAlpha = 0.2;
      drawRoundedRect(ctx, fx, 270, 6, 150, 3);
      ctx.fill();
      ctx.globalAlpha = 0.35;
      drawRoundedRect(ctx, fx - 14, 315 + (i % 2) * 44, 34, 20, 8);
      ctx.fill();
    }
  } else if (unitId === 'maintenance-electrical') {
    // Circuit traces and nodes
    ctx.globalAlpha = 0.18;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(690, 180);
    ctx.lineTo(820, 180);
    ctx.lineTo(860, 220);
    ctx.lineTo(1010, 220);
    ctx.moveTo(740, 280);
    ctx.lineTo(890, 280);
    ctx.lineTo(930, 320);
    ctx.lineTo(1020, 320);
    ctx.stroke();

    [
      [820, 180],
      [860, 220],
      [890, 280],
      [930, 320],
    ].forEach(([cx, cy]) => {
      ctx.globalAlpha = 0.32;
      ctx.beginPath();
      ctx.arc(cx, cy, 8, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (unitId === 'audio-editing') {
    // Waveform and playhead
    const heights = [26, 62, 102, 54, 128, 80, 44, 96, 64, 34];
    heights.forEach((h, i) => {
      ctx.globalAlpha = 0.16;
      drawRoundedRect(ctx, 700 + i * 32, 245 - h / 2, 16, h, 8);
      ctx.fill();
    });
    ctx.globalAlpha = 0.4;
    drawRoundedRect(ctx, 844, 165, 4, 160, 2);
    ctx.fill();
  } else {
    // Quality Control scan rings & radar arc
    ctx.globalAlpha = 0.18;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(880, 260, 104, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.25;
    ctx.setLineDash([14, 10]);
    ctx.beginPath();
    ctx.arc(880, 260, 68, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function drawTruncatedCenteredText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  y: number,
  maxWidth: number,
) {
  let out = text.trim();
  while (out.length > 3 && ctx.measureText(out).width > maxWidth) {
    out = `${out.slice(0, -2)}…`;
  }
  ctx.fillText(out, centerX, y);
}

export function MemberIdCard({
  uid,
  displayName,
  photoURL = '',
  memberCode,
  unitId,
  unitName,
  role,
  unitConfirmed = true,
  showDownload = true,
  compact = false,
  onChangePhoto,
  className = '',
}: MemberIdCardProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [exportState, setExportState] = useState<'idle' | 'png' | 'pdf' | 'gallery'>('idle');
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [offlineReady, setOfflineReady] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isConfirmed = role !== 'member' || unitConfirmed !== false;
  const cachedFallback = useMemo(() => loadIdCardOfflineSnapshot(uid), [uid]);

  const effectiveName = displayName || cachedFallback?.displayName || 'Team Member';
  const effectiveCode = (memberCode || cachedFallback?.memberCode || 'DCN-MEMBER').toUpperCase();
  const effectiveUnitId = unitId || cachedFallback?.unitId || '';
  const effectiveUnitName = unitName || cachedFallback?.unitName || 'Technical Team';
  const effectivePhoto = photoURL || cachedFallback?.photoURL || '';

  const unitTheme = getUnitTheme(effectiveUnitId);
  const accentHex = UNIT_ACCENT_HEX[effectiveUnitId] ?? '#FFC20E';

  // Scannable QR links to public zero-PII verification page (/verify/:memberCode)
  const verificationUrl = useMemo(
    () => buildMemberVerificationUrl(effectiveCode),
    [effectiveCode],
  );

  // Generate crisp high-res QR code offline in browser
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(verificationUrl, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 480,
      color: {
        dark: '#0A0A0A',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [verificationUrl]);

  // Persist offline snapshot & local verification lookup
  useEffect(() => {
    if (!uid || !effectiveCode) return;
    const nowIso = new Date().toISOString();
    saveIdCardOfflineSnapshot({
      uid,
      displayName: effectiveName,
      photoURL: effectivePhoto,
      memberCode: effectiveCode,
      unitId: effectiveUnitId,
      unitName: effectiveUnitName,
      role,
      unitConfirmed: isConfirmed,
      qrPayload: verificationUrl,
      savedAt: nowIso,
    });
    saveLocalMemberVerification({
      memberCode: effectiveCode,
      displayName: effectiveName,
      unitId: effectiveUnitId,
      unitName: effectiveUnitName,
      status: isConfirmed ? 'active' : 'pending',
      updatedAt: nowIso,
    });
    setOfflineReady(true);
  }, [
    effectiveCode,
    effectiveName,
    effectivePhoto,
    effectiveUnitId,
    effectiveUnitName,
    isConfirmed,
    role,
    uid,
    verificationUrl,
  ]);

  const renderHighResPortraitCanvas = async (): Promise<HTMLCanvasElement | null> => {
    if (typeof document !== 'undefined' && 'fonts' in document) {
      try {
        await document.fonts.ready;
      } catch {
        // Proceed with system fallback font
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = CARD_WIDTH;
    canvas.height = CARD_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // 1. Deep Black Card Background with subtle radial yellow glow
    drawRoundedRect(ctx, 0, 0, CARD_WIDTH, CARD_HEIGHT, 56);
    ctx.fillStyle = '#0A0A0A';
    ctx.fill();

    const topGlow = ctx.createRadialGradient(
      CARD_WIDTH * 0.5,
      260,
      40,
      CARD_WIDTH * 0.5,
      260,
      620,
    );
    topGlow.addColorStop(0, 'rgba(255, 194, 14, 0.22)');
    topGlow.addColorStop(0.55, 'rgba(255, 194, 14, 0.06)');
    topGlow.addColorStop(1, 'rgba(10, 10, 10, 0)');
    ctx.fillStyle = topGlow;
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

    // Subtle unit motif graphic in upper-right
    drawUnitMotifOnCanvas(ctx, effectiveUnitId, accentHex);

    // Outer subtle gold hairline frame
    drawRoundedRect(ctx, 20, 20, CARD_WIDTH - 40, CARD_HEIGHT - 40, 44);
    ctx.strokeStyle = 'rgba(255, 194, 14, 0.34)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // 2. Top Brand Header
    // Yellow mark box
    drawRoundedRect(ctx, 76, 76, 84, 84, 22);
    ctx.fillStyle = '#FFC20E';
    ctx.fill();

    // Synergy pulse wave inside BrandMark
    ctx.save();
    ctx.strokeStyle = '#0A0A0A';
    ctx.lineWidth = 6.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(92, 118);
    ctx.lineTo(102, 118);
    ctx.lineTo(110, 100);
    ctx.lineTo(123, 136);
    ctx.lineTo(131, 118);
    ctx.lineTo(144, 118);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 38px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Synergy Hub', 184, 114);

    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('Official Member Credential', 184, 148);

    // Status pill (Active member vs Pending unit confirmation)
    const statusLabel = isConfirmed ? 'ACTIVE MEMBER' : 'PENDING UNIT CONFIRMATION';
    ctx.font = '800 20px "Plus Jakarta Sans", system-ui, sans-serif';
    const statusW = Math.min(460, ctx.measureText(statusLabel).width + 52);
    const statusX = CARD_WIDTH / 2 - statusW / 2;
    drawRoundedRect(ctx, statusX, 212, statusW, 54, 27);
    ctx.fillStyle = isConfirmed ? '#FFC20E' : 'rgba(255, 194, 14, 0.16)';
    ctx.fill();
    if (!isConfirmed) {
      ctx.strokeStyle = 'rgba(255, 194, 14, 0.55)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    ctx.fillStyle = isConfirmed ? '#0A0A0A' : '#FFC20E';
    ctx.textAlign = 'center';
    ctx.fillText(statusLabel, CARD_WIDTH / 2, 246);

    // 3. Large Circular Portrait Photo
    const avatarCx = CARD_WIDTH / 2;
    const avatarCy = 468;
    const avatarR = 148;

    // Subtle glowing halo
    ctx.save();
    ctx.beginPath();
    ctx.arc(avatarCx, avatarCy, avatarR + 18, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 194, 14, 0.25)';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();

    const loadedPhoto = effectivePhoto ? await loadImage(effectivePhoto) : null;
    ctx.save();
    ctx.beginPath();
    ctx.arc(avatarCx, avatarCy, avatarR, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    if (loadedPhoto) {
      const minSide = Math.min(loadedPhoto.width, loadedPhoto.height);
      const sx = (loadedPhoto.width - minSide) / 2;
      const sy = (loadedPhoto.height - minSide) / 2;
      ctx.drawImage(
        loadedPhoto,
        sx,
        sy,
        minSide,
        minSide,
        avatarCx - avatarR,
        avatarCy - avatarR,
        avatarR * 2,
        avatarR * 2,
      );
    } else {
      ctx.fillStyle = '#FFC20E';
      ctx.fillRect(
        avatarCx - avatarR,
        avatarCy - avatarR,
        avatarR * 2,
        avatarR * 2,
      );
      ctx.fillStyle = '#0A0A0A';
      ctx.font = '800 96px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(getInitials(effectiveName), avatarCx, avatarCy + 4);
      ctx.textBaseline = 'alphabetic';
    }
    ctx.restore();

    // Crisp yellow border around circular photo
    ctx.beginPath();
    ctx.arc(avatarCx, avatarCy, avatarR, 0, Math.PI * 2);
    ctx.strokeStyle = '#FFC20E';
    ctx.lineWidth = 8;
    ctx.stroke();

    // 4. Member Name, Unit Badge & Role
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 58px "Plus Jakarta Sans", system-ui, sans-serif';
    drawTruncatedCenteredText(ctx, effectiveName, CARD_WIDTH / 2, 706, 920);

    // Unit accent pill
    ctx.font = '800 28px "Plus Jakarta Sans", system-ui, sans-serif';
    const unitPillW = Math.min(820, ctx.measureText(effectiveUnitName).width + 76);
    drawRoundedRect(ctx, CARD_WIDTH / 2 - unitPillW / 2, 742, unitPillW, 64, 32);
    ctx.fillStyle = 'rgba(255, 194, 14, 0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 194, 14, 0.45)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = '#FFC20E';
    ctx.fillText(effectiveUnitName, CARD_WIDTH / 2, 784);

    // Role subtitle
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.font = '600 28px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(ROLE_LABELS[role], CARD_WIDTH / 2, 856);

    // 5. Yellow-accented Member Number & QR Verification Card Plate
    drawRoundedRect(ctx, 76, 912, CARD_WIDTH - 152, 512, 36);
    ctx.fillStyle = '#151513';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Member Number
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.56)';
    ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('MEMBER NUMBER', CARD_WIDTH / 2, 972);

    ctx.fillStyle = '#FFC20E';
    ctx.font = '800 46px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(effectiveCode, CARD_WIDTH / 2, 1028);

    // QR Code Container
    const qrBoxSize = 310;
    const qrBoxX = CARD_WIDTH / 2 - qrBoxSize / 2;
    const qrBoxY = 1064;
    drawRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 28);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();

    const freshQrUrl =
      qrDataUrl ||
      (await QRCode.toDataURL(verificationUrl, {
        errorCorrectionLevel: 'M',
        margin: 1,
        width: 480,
        color: { dark: '#0A0A0A', light: '#FFFFFF' },
      }));

    if (freshQrUrl) {
      const qrImg = await loadImage(freshQrUrl);
      if (qrImg) {
        ctx.drawImage(qrImg, qrBoxX + 18, qrBoxY + 18, qrBoxSize - 36, qrBoxSize - 36);
      }
    }

    ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
    ctx.font = '600 20px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('Scan to verify membership status', CARD_WIDTH / 2, 1404);

    // 6. Footer Ministry Signature
    ctx.fillStyle = '#FFC20E';
    drawRoundedRect(ctx, CARD_WIDTH / 2 - 48, 1474, 96, 8, 4);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 25px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      'Disciples Christian Network, Technical Team',
      CARD_WIDTH / 2,
      1534,
    );

    ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
    ctx.font = '500 19px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      unitTheme?.heroLine || 'Serve with clarity. Every service, every role.',
      CARD_WIDTH / 2,
      1570,
    );

    return canvas;
  };

  const triggerDownload = (href: string, filename: string) => {
    const link = document.createElement('a');
    link.download = filename;
    link.href = href;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadPng = async () => {
    setExportState('png');
    setExportNote(null);
    try {
      const canvas = await renderHighResPortraitCanvas();
      if (!canvas) return;
      const dataUrl = canvas.toDataURL('image/png', 1.0);
      triggerDownload(dataUrl, `synergy-hub-id-${effectiveCode.toLowerCase()}.png`);
      setExportNote('Saved crisp portrait ID image (PNG).');
    } finally {
      setExportState('idle');
    }
  };

  const handleDownloadPdf = async () => {
    setExportState('pdf');
    setExportNote(null);
    try {
      const canvas = await renderHighResPortraitCanvas();
      if (!canvas) return;
      const dataUrl = canvas.toDataURL('image/png', 1.0);
      // 90mm x 135mm portrait credential card PDF (exact 2:3 ratio matching 1080x1620)
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: [90, 135],
        compress: true,
      });
      pdf.addImage(dataUrl, 'PNG', 0, 0, 90, 135, undefined, 'FAST');
      pdf.save(`synergy-hub-id-${effectiveCode.toLowerCase()}.pdf`);
      setExportNote('Saved printable portrait ID card (PDF).');
    } finally {
      setExportState('idle');
    }
  };

  const handleAddToGallery = async () => {
    setExportState('gallery');
    setExportNote(null);
    try {
      const canvas = await renderHighResPortraitCanvas();
      if (!canvas) return;
      const fileName = `synergy-hub-id-${effectiveCode.toLowerCase()}.png`;
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png', 1.0),
      );

      if (blob && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          const file = new File([blob], fileName, { type: 'image/png' });
          if (
            typeof navigator.canShare !== 'function' ||
            navigator.canShare({ files: [file] })
          ) {
            await navigator.share({
              files: [file],
              title: `${effectiveName} — Synergy Hub Member ID`,
              text: 'Disciples Christian Network, Technical Team Member ID Card',
            });
            setExportNote('Opened share sheet — choose Save Image to add to your gallery.');
            return;
          }
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') {
            return;
          }
          // Fall back cleanly to direct PNG download
        }
      }

      const dataUrl = canvas.toDataURL('image/png', 1.0);
      triggerDownload(dataUrl, fileName);
      setExportNote('Saved to Downloads — open the image on your phone to add to Photos.');
    } finally {
      setExportState('idle');
    }
  };

  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onChangePhoto) return;
    if (!file.type.startsWith('image/') || file.size > 6 * 1024 * 1024) {
      setExportNote('Please pick a JPG, PNG, or WebP photo under 6 MB.');
      return;
    }
    try {
      const compressed = await compressAvatarUpload(file);
      if (compressed) {
        await onChangePhoto(compressed);
        setExportNote('Photo updated on your Member ID card.');
      }
    } catch {
      setExportNote('Could not load that image. Try another photo.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div
      className={`flex flex-col items-center gap-4 ${className}`}
      data-testid="member-id-card"
    >
      {/* Portrait Member ID Card (Black & Yellow with Unit Accent) */}
      <div
        className={`relative w-full ${
          compact ? 'max-w-[330px]' : 'max-w-[360px]'
        } overflow-hidden rounded-[26px] bg-[#0A0A0A] text-white border border-[#FFC20E]/35 shadow-[0_22px_52px_rgba(10,10,10,0.28)]`}
      >
        {/* Subtle Yellow Ambient Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-72 h-72 rounded-full bg-[#FFC20E]/20 blur-[70px]"
        />

        {/* Unit-Themed SVG Motif */}
        <UnitHeroMotif
          unitId={effectiveUnitId}
          variant="dark"
          className="absolute right-0 top-3 w-40 h-28 opacity-30 pointer-events-none"
        />

        <div className={`relative z-10 flex flex-col items-center text-center ${compact ? 'p-5' : 'p-6'}`}>
          {/* Top Brand Row */}
          <div className="w-full flex items-center justify-between gap-2 pb-4 border-b border-white/10">
            <div className="flex items-center gap-2.5 text-left min-w-0">
              <BrandMark size="sm" inverted />
              <div className="min-w-0">
                <p className="text-sm font-extrabold tracking-tight text-white leading-tight truncate">
                  Synergy Hub
                </p>
                <p className="text-[10px] font-semibold text-white/60 leading-tight truncate">
                  Technical Team Credential
                </p>
              </div>
            </div>
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: accentHex }}
              aria-hidden="true"
            />
          </div>

          {/* Live Status Chip (Active member vs Pending unit confirmation) */}
          <div className="mt-4">
            <span
              data-testid="member-id-status"
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-extrabold tracking-wide ${
                isConfirmed
                  ? 'bg-[#FFC20E] text-[#0A0A0A]'
                  : 'bg-[#FFC20E]/15 text-[#FFC20E] border border-[#FFC20E]/45'
              }`}
            >
              {isConfirmed ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Active member
                </>
              ) : (
                <>
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  Pending unit confirmation
                </>
              )}
            </span>
          </div>

          {/* Circular Photo (Replaceable when onChangePhoto is provided) */}
          <div className="relative mt-5">
            <div className="p-1 rounded-full ring-2 ring-[#FFC20E] ring-offset-4 ring-offset-[#0A0A0A]">
              <Avatar
                name={effectiveName}
                src={effectivePhoto}
                size="lg"
                inverted
                className="!w-24 !h-24 !text-2xl"
              />
            </div>

            {onChangePhoto && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoFileChange}
                  className="sr-only"
                  aria-label="Replace Member ID photo"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Replace photo"
                  aria-label="Replace photo"
                  className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-[#FFC20E] text-[#0A0A0A] border-2 border-[#0A0A0A] flex items-center justify-center shadow-md hover:bg-[#E8AE00] transition-colors"
                >
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </>
            )}
          </div>

          {/* Name, Unit & Role */}
          <div className="mt-4 space-y-2 w-full">
            <h4 className="text-xl font-extrabold tracking-tight text-white leading-tight truncate px-1">
              {effectiveName}
            </h4>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <UnitBadge
                unitId={effectiveUnitId}
                label={effectiveUnitName}
                size="sm"
                onDark
              />
            </div>
            <p className="text-xs font-semibold text-white/65">{ROLE_LABELS[role]}</p>
          </div>

          {/* Member Number + QR Verification Panel */}
          <div className="mt-5 w-full rounded-[18px] bg-white/[0.05] border border-white/10 p-4 flex flex-col items-center gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-white/55">
                Member Number
              </p>
              <p className="text-lg font-extrabold font-mono tabular-nums text-[#FFC20E] tracking-tight mt-0.5">
                {effectiveCode}
              </p>
            </div>

            <div className="rounded-2xl bg-white p-2.5 shadow-[0_6px_20px_rgba(0,0,0,0.35)]">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`Verification QR code for ${effectiveName} (${effectiveCode})`}
                  width={compact ? 112 : 124}
                  height={compact ? 112 : 124}
                  className="block rounded-lg"
                  data-testid="member-id-qr"
                />
              ) : (
                <div
                  className="rounded-lg bg-[#F2F2EC] animate-pulse"
                  style={{
                    width: compact ? 112 : 124,
                    height: compact ? 112 : 124,
                  }}
                  aria-hidden="true"
                />
              )}
            </div>

            <p className="text-[11px] font-medium text-white/55">
              Scan to verify membership status
            </p>
          </div>

          {/* Ministry Footer Signature */}
          <div className="mt-4 pt-3 w-full border-t border-white/10 space-y-1">
            <p className="text-[11px] font-bold text-white/90">
              Disciples Christian Network, Technical Team
            </p>
            {offlineReady && (
              <p className="text-[10px] font-medium text-white/50 inline-flex items-center gap-1">
                <WifiOff className="w-2.5 h-2.5" aria-hidden="true" />
                Saved offline for check-in
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Export Actions: PNG, PDF, Add to Phone Gallery */}
      {showDownload && (
        <div className="w-full max-w-[360px] flex flex-col gap-2.5">
          <Button
            type="button"
            variant="primary"
            size="md"
            fullWidth
            data-testid="download-id-png-btn"
            loading={exportState === 'png'}
            loadingLabel="Saving PNG..."
            disabled={exportState !== 'idle' && exportState !== 'png'}
            onClick={handleDownloadPng}
            leftIcon={<Download className="w-4 h-4" aria-hidden="true" />}
          >
            Download as image (PNG)
          </Button>

          <Button
            type="button"
            variant="secondary"
            size="md"
            fullWidth
            data-testid="download-id-pdf-btn"
            loading={exportState === 'pdf'}
            loadingLabel="Saving PDF..."
            disabled={exportState !== 'idle' && exportState !== 'pdf'}
            onClick={handleDownloadPdf}
            leftIcon={<FileText className="w-4 h-4" aria-hidden="true" />}
          >
            Download as PDF
          </Button>

          <Button
            type="button"
            variant="outlined"
            size="md"
            fullWidth
            data-testid="add-id-gallery-btn"
            loading={exportState === 'gallery'}
            loadingLabel="Preparing..."
            disabled={exportState !== 'idle' && exportState !== 'gallery'}
            onClick={handleAddToGallery}
            leftIcon={<ImageDown className="w-4 h-4" aria-hidden="true" />}
          >
            Add to phone gallery
          </Button>

          {exportNote && (
            <p
              role="status"
              className="text-xs font-semibold text-[#16A34A] flex items-center justify-center gap-1.5 text-center"
            >
              <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{exportNote}</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
