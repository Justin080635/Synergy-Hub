import { jsPDF } from 'jspdf';
import {
  ACTION_CATEGORY_LABELS,
  ACTION_STATUS_META,
  formatShortDate,
} from './actionPoints';
import { DEFAULT_UNITS, getUnitName } from './permissions';
import type { MinistryUnit, WeeklyReviewDecision } from '../types/synergy';

export function formatWeeklyReviewSummaryText(params: {
  reviewWeekLabel: string;
  unitLabel: string;
  reviewerName: string;
  decisions: readonly WeeklyReviewDecision[];
  units?: readonly MinistryUnit[];
}): string {
  const units = params.units ?? DEFAULT_UNITS;
  const lines: string[] = [
    `SYNERGY HUB — WEEKLY REVIEW SUMMARY`,
    `${params.reviewWeekLabel} · ${params.unitLabel}`,
    `Reviewed by: ${params.reviewerName}`,
    '',
  ];

  if (params.decisions.length === 0) {
    lines.push('No items updated in this session.');
    return lines.join('\n');
  }

  params.decisions.forEach((d, idx) => {
    const statusLabel = ACTION_STATUS_META[d.status].label;
    const catLabel = ACTION_CATEGORY_LABELS[d.category];
    const unitName = getUnitName(d.unitId, units);
    const metaParts = [statusLabel, unitName, catLabel];
    if (d.ownerName) metaParts.push(`Owner: ${d.ownerName}`);
    if (d.dueDate) metaParts.push(`Due: ${formatShortDate(d.dueDate)}`);
    lines.push(`${idx + 1}. ${d.text}`);
    lines.push(`   [${metaParts.join(' · ')}]`);
    if (d.note) {
      lines.push(`   Note: ${d.note}`);
    }
  });

  return lines.join('\n');
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const next = current ? `${current} ${w}` : w;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      if (current) lines.push(current);
      current = w;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

export function exportWeeklyReviewAsPng(params: {
  reviewWeekLabel: string;
  unitLabel: string;
  reviewerName: string;
  decisions: readonly WeeklyReviewDecision[];
  units?: readonly MinistryUnit[];
}): string | null {
  if (typeof document === 'undefined') return null;
  const units = params.units ?? DEFAULT_UNITS;
  const items = params.decisions.slice(0, 14);
  const width = 1080;
  const rowHeight = 108;
  const headerHeight = 190;
  const footerHeight = 72;
  const height = Math.max(540, headerHeight + items.length * rowHeight + footerHeight);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Off-white background
  ctx.fillStyle = '#FAFAF7';
  ctx.fillRect(0, 0, width, height);

  // Crisp black header bar
  ctx.fillStyle = '#0A0A0A';
  ctx.fillRect(0, 0, width, headerHeight);

  // Yellow Sync accent strip
  ctx.fillStyle = '#FFC20E';
  ctx.fillRect(0, headerHeight - 8, width, 8);

  ctx.fillStyle = '#FFC20E';
  ctx.font = '700 18px system-ui, -apple-system, sans-serif';
  ctx.fillText('SYNERGY HUB · WEEKLY REVIEW SUMMARY', 52, 58);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 38px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${params.reviewWeekLabel} — ${params.unitLabel}`, 52, 110);

  ctx.fillStyle = '#D4D4D4';
  ctx.font = '500 20px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `${params.decisions.length} ${params.decisions.length === 1 ? 'item' : 'items'} reviewed · Led by ${params.reviewerName}`,
    52,
    150,
  );

  // Cards
  let y = headerHeight + 28;
  for (const d of items) {
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#E6E6DF';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(48, y, width - 96, rowHeight - 16, 16);
    ctx.fill();
    ctx.stroke();

    // Status pill on right
    const statusLabel = ACTION_STATUS_META[d.status].label;
    ctx.fillStyle = d.status === 'verified' ? '#0A0A0A' : '#FFF5D1';
    ctx.beginPath();
    ctx.roundRect(width - 210, y + 18, 138, 34, 10);
    ctx.fill();
    ctx.fillStyle = d.status === 'verified' ? '#FFC20E' : '#6B4E00';
    ctx.font = '700 15px system-ui, -apple-system, sans-serif';
    ctx.fillText(statusLabel, width - 192, y + 40);

    // Item text
    ctx.fillStyle = '#0A0A0A';
    ctx.font = '700 21px system-ui, -apple-system, sans-serif';
    const textLines = wrapCanvasText(ctx, d.text, width - 310, 2);
    textLines.forEach((line, li) => {
      ctx.fillText(line, 72, y + 36 + li * 26);
    });

    // Meta line
    const meta = [
      getUnitName(d.unitId, units),
      ACTION_CATEGORY_LABELS[d.category],
      d.ownerName ? `Owner: ${d.ownerName}` : 'Unassigned',
      d.dueDate ? `Due ${formatShortDate(d.dueDate)}` : '',
    ]
      .filter(Boolean)
      .join(' · ');

    ctx.fillStyle = '#525252';
    ctx.font = '500 16px system-ui, -apple-system, sans-serif';
    ctx.fillText(meta.slice(0, 88), 72, y + rowHeight - 28);

    y += rowHeight;
  }

  ctx.fillStyle = '#737373';
  ctx.font = '500 16px system-ui, -apple-system, sans-serif';
  ctx.fillText('Disciples Christian Network · Technical Team Operations', 52, height - 28);

  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `synergy-weekly-review-${params.reviewWeekLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
  link.click();
  return dataUrl;
}

export function exportWeeklyReviewAsPdf(params: {
  reviewWeekLabel: string;
  unitLabel: string;
  reviewerName: string;
  decisions: readonly WeeklyReviewDecision[];
  units?: readonly MinistryUnit[];
}): void {
  const units = params.units ?? DEFAULT_UNITS;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Header
  doc.setFillColor(10, 10, 10);
  doc.rect(0, 0, pageWidth, 88, 'F');
  doc.setFillColor(255, 194, 14);
  doc.rect(0, 84, pageWidth, 4, 'F');

  doc.setTextColor(255, 194, 14);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('SYNERGY HUB · WEEKLY REVIEW SUMMARY', 40, 30);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(`${params.reviewWeekLabel} — ${params.unitLabel}`, 40, 54);

  doc.setTextColor(210, 210, 210);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(
    `${params.decisions.length} items reviewed · Led by ${params.reviewerName}`,
    40,
    72,
  );

  let y = 114;
  for (let i = 0; i < params.decisions.length; i += 1) {
    const d = params.decisions[i];
    if (y > pageHeight - 96) {
      doc.addPage();
      y = 48;
    }

    doc.setDrawColor(230, 230, 223);
    doc.setFillColor(250, 250, 247);
    doc.roundedRect(36, y - 14, pageWidth - 72, d.note ? 66 : 50, 6, 6, 'FD');

    doc.setTextColor(10, 10, 10);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    const title = doc.splitTextToSize(`${i + 1}. ${d.text}`, pageWidth - 180)[0] || d.text;
    doc.text(title, 48, y + 2);

    doc.setTextColor(120, 88, 0);
    doc.setFontSize(9);
    doc.text(ACTION_STATUS_META[d.status].label.toUpperCase(), pageWidth - 118, y + 2);

    const meta = [
      getUnitName(d.unitId, units),
      ACTION_CATEGORY_LABELS[d.category],
      d.ownerName ? `Owner: ${d.ownerName}` : 'Unassigned',
      d.dueDate ? `Due: ${formatShortDate(d.dueDate)}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    doc.setTextColor(82, 82, 82);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(meta, 48, y + 20);

    if (d.note) {
      doc.setTextColor(55, 55, 55);
      const noteLine = doc.splitTextToSize(`Note: ${d.note}`, pageWidth - 104)[0] || d.note;
      doc.text(noteLine, 48, y + 36);
      y += 78;
    } else {
      y += 62;
    }
  }

  doc.save(
    `synergy-weekly-review-${params.reviewWeekLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`,
  );
}
