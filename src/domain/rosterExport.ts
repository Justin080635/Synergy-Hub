import { jsPDF } from 'jspdf';
import { getUnitName } from './permissions';
import { formatRosterDateFriendly } from './rosterParser';
import { formatTime12Hour } from './schedule';
import type { MinistryUnit, RosterEntry, UnitSlug } from '../types/synergy';

export interface RosterExportOptions {
  title: string;
  subtitle: string;
  entries: readonly RosterEntry[];
  units: readonly MinistryUnit[];
  unitScope?: UnitSlug | 'all';
}

const UNIT_EXPORT_ACCENT: Record<UnitSlug, string> = {
  console: '#EAB308',
  'maintenance-electrical': '#F97316',
  'audio-editing': '#8B5CF6',
  'quality-control': '#10B981',
};

interface GroupedDateExport {
  date: string;
  dateLabel: string;
  serviceName: string;
  setupTime: string;
  entries: RosterEntry[];
}

function groupEntriesByDate(entries: readonly RosterEntry[]): GroupedDateExport[] {
  const map = new Map<string, RosterEntry[]>();
  const sorted = [...entries].sort((a, b) => {
    const d = a.date.localeCompare(b.date);
    if (d !== 0) return d;
    return a.dutyRole.localeCompare(b.dutyRole);
  });
  for (const e of sorted) {
    const list = map.get(e.date) ?? [];
    list.push(e);
    map.set(e.date, list);
  }
  return Array.from(map.entries()).map(([date, list]) => ({
    date,
    dateLabel: formatRosterDateFriendly(date),
    serviceName: list[0]?.serviceName || 'Church Service',
    setupTime: list[0]?.setupTime ? formatTime12Hour(list[0].setupTime) : '',
    entries: list,
  }));
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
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

/**
 * Generates a crisp WhatsApp-ready PNG poster for a published roster and downloads it.
 */
export async function exportRosterAsPng(options: RosterExportOptions): Promise<string> {
  const grouped = groupEntriesByDate(options.entries);
  const width = 1080;
  const paddingX = 56;
  const cardWidth = width - paddingX * 2;
  const headerHeight = 230;
  const footerHeight = 92;

  const cardHeights = grouped.map((g) => 84 + Math.max(1, g.entries.length) * 54 + 20);
  const bodyHeight =
    grouped.length === 0
      ? 180
      : cardHeights.reduce((acc, h) => acc + h + 20, 0) + 28;
  const height = Math.max(640, headerHeight + bodyHeight + footerHeight);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not prepare image export in this browser.');
  }

  // Off-white page background (#FAFAF7)
  ctx.fillStyle = '#FAFAF7';
  ctx.fillRect(0, 0, width, height);

  // Bold Synergy Hub black hero header (#0A0A0A)
  ctx.fillStyle = '#0A0A0A';
  ctx.fillRect(0, 0, width, headerHeight);

  // Soft yellow corner glow
  const accentColor =
    options.unitScope && options.unitScope !== 'all'
      ? UNIT_EXPORT_ACCENT[options.unitScope] ?? '#FFC20E'
      : '#FFC20E';

  const glow = ctx.createRadialGradient(width - 140, 40, 10, width - 140, 40, 320);
  glow.addColorStop(0, 'rgba(255, 194, 14, 0.28)');
  glow.addColorStop(1, 'rgba(255, 194, 14, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, headerHeight);

  // Accent top bar
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, width, 8);

  // Brand tag
  ctx.fillStyle = '#FFC20E';
  ctx.font = '700 20px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText('SYNERGY HUB  •  DISCIPLES CHRISTIAN NETWORK', paddingX, 68);

  // Main roster title
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 44px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText(options.title.slice(0, 44), paddingX, 134);

  // Subtitle
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.font = '500 22px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText(options.subtitle.slice(0, 74), paddingX, 180);

  // Render grouped date cards
  let y = headerHeight + 34;

  if (grouped.length === 0) {
    ctx.fillStyle = '#525252';
    ctx.font = '600 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('No roster assignments in this view.', paddingX, y + 60);
  } else {
    grouped.forEach((group, idx) => {
      const cardH = cardHeights[idx];
      drawRoundedRect(ctx, paddingX, y, cardWidth, cardH, 24);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(10, 10, 10, 0.08)';
      ctx.stroke();

      // Date header strip inside card
      ctx.fillStyle = '#0A0A0A';
      ctx.font = '800 25px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(group.dateLabel, paddingX + 28, y + 44);

      const metaRight = `${group.serviceName}${group.setupTime ? `  •  Setup ${group.setupTime}` : ''}`;
      ctx.fillStyle = '#737373';
      ctx.font = '600 19px "Plus Jakarta Sans", system-ui, sans-serif';
      const metaWidth = ctx.measureText(metaRight).width;
      ctx.fillText(metaRight, paddingX + cardWidth - 28 - metaWidth, y + 44);

      // Divider
      ctx.strokeStyle = 'rgba(10, 10, 10, 0.07)';
      ctx.beginPath();
      ctx.moveTo(paddingX + 28, y + 66);
      ctx.lineTo(paddingX + cardWidth - 28, y + 66);
      ctx.stroke();

      // Entries inside card
      group.entries.forEach((entry, rowIdx) => {
        const rowY = y + 108 + rowIdx * 54;
        const unitDot = UNIT_EXPORT_ACCENT[entry.unitId] ?? '#FFC20E';

        ctx.fillStyle = unitDot;
        ctx.beginPath();
        ctx.arc(paddingX + 36, rowY - 7, 6, 0, Math.PI * 2);
        ctx.fill();

        const personLabel = entry.assignedUserName || 'Unassigned';
        ctx.fillStyle = '#0A0A0A';
        ctx.font = '700 23px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(personLabel.slice(0, 34), paddingX + 56, rowY);

        const unitName = getUnitName(entry.unitId, options.units);
        const roleLabel =
          options.unitScope === 'all' ? `${entry.dutyRole} • ${unitName}` : entry.dutyRole;
        ctx.fillStyle = '#525252';
        ctx.font = '600 19px "Plus Jakarta Sans", system-ui, sans-serif';
        const roleW = ctx.measureText(roleLabel).width;
        ctx.fillText(roleLabel.slice(0, 42), paddingX + cardWidth - 28 - roleW, rowY);
      });

      y += cardH + 20;
    });
  }

  // Footer
  ctx.fillStyle = '#737373';
  ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    'Serve with clarity. Every service, every role.  •  Synergy Hub Technical Team',
    paddingX,
    height - 38,
  );

  const safeSlug = options.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'synergy-roster';
  const fileName = `${safeSlug}.png`;

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png', 1),
  );
  if (blob) {
    triggerBlobDownload(blob, fileName);
  }
  return fileName;
}

/**
 * Generates a clean printable PDF roster using jsPDF and triggers download.
 */
export function exportRosterAsPdf(options: RosterExportOptions): string {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 42;
  const contentWidth = pageWidth - margin * 2;
  const grouped = groupEntriesByDate(options.entries);

  // Header band
  doc.setFillColor(10, 10, 10);
  doc.rect(0, 0, pageWidth, 108, 'F');
  doc.setFillColor(255, 194, 14);
  doc.rect(0, 0, pageWidth, 5, 'F');

  doc.setTextColor(255, 194, 14);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('SYNERGY HUB  •  DISCIPLES CHRISTIAN NETWORK TECHNICAL TEAM', margin, 32);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(20);
  doc.text(options.title.slice(0, 56), margin, 64);

  doc.setTextColor(210, 210, 210);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(options.subtitle.slice(0, 86), margin, 86);

  let y = 132;

  if (grouped.length === 0) {
    doc.setTextColor(60, 60, 60);
    doc.setFontSize(12);
    doc.text('No roster entries in this view.', margin, y);
  } else {
    for (const group of grouped) {
      const neededHeight = 38 + group.entries.length * 22 + 16;
      if (y + neededHeight > pageHeight - 54) {
        doc.addPage();
        y = 48;
      }

      doc.setFillColor(248, 248, 244);
      doc.setDrawColor(228, 228, 222);
      doc.roundedRect(margin, y, contentWidth, neededHeight, 8, 8, 'FD');

      doc.setTextColor(10, 10, 10);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.text(group.dateLabel, margin + 14, y + 22);

      const rightMeta = `${group.serviceName}${group.setupTime ? ` · Setup ${group.setupTime}` : ''}`;
      doc.setTextColor(100, 100, 100);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.text(rightMeta, pageWidth - margin - 14, y + 22, { align: 'right' });

      let rowY = y + 44;
      for (const entry of group.entries) {
        doc.setTextColor(15, 15, 15);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10.5);
        doc.text(entry.assignedUserName || 'Unassigned', margin + 16, rowY);

        const unitName = getUnitName(entry.unitId, options.units);
        const roleTxt =
          options.unitScope === 'all' ? `${entry.dutyRole} (${unitName})` : entry.dutyRole;
        doc.setTextColor(80, 80, 80);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.text(roleTxt, pageWidth - margin - 14, rowY, { align: 'right' });
        rowY += 22;
      }

      y += neededHeight + 12;
    }
  }

  // Footer
  doc.setTextColor(120, 120, 120);
  doc.setFontSize(8.5);
  doc.text('Generated by Synergy Hub · Africa/Lagos', margin, pageHeight - 24);

  const safeSlug = options.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'synergy-roster';
  const fileName = `${safeSlug}.pdf`;
  doc.save(fileName);
  return fileName;
}
