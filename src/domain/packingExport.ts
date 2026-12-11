import { jsPDF } from 'jspdf';
import type { PackingRun, PackingTemplate } from '../types/synergy';
import {
  DEFAULT_CONTAINER_LABEL,
  PACKING_EVENT_TYPE_LABELS,
  PACKING_ITEM_STATUS_META,
  computePackingProgress,
} from './packingLists';
import { getUnitName } from './permissions';

export function formatPackingListForWhatsApp(
  template: PackingTemplate,
  run?: PackingRun | null
): string {
  const unitLabel = getUnitName(template.unitId);
  const lines: string[] = [];

  lines.push(`*${template.title.toUpperCase()}*`);
  lines.push(`${unitLabel} · ${PACKING_EVENT_TYPE_LABELS[template.eventType]}`);
  if (run?.packingTime || run?.packingVenue) {
    lines.push(
      `Packing: ${[run.packingTime, run.packingVenue].filter(Boolean).join(' @ ')}`
    );
  }
  lines.push('');

  if (template.doNotBring.length > 0) {
    lines.push(`*DO NOT BRING:* ${template.doNotBring.join(', ')}`);
    lines.push('');
  }

  // Group by container
  const groups = new Map<string, typeof template.items>();
  template.items.forEach((item) => {
    const key = item.container.trim() || DEFAULT_CONTAINER_LABEL;
    const list = groups.get(key) || [];
    list.push(item);
    groups.set(key, list);
  });

  let idx = 1;
  groups.forEach((items, container) => {
    lines.push(`*${container}*`);
    items.forEach((item) => {
      const packed = Boolean(run?.itemStates?.[item.id]?.packed);
      const tick = run ? (packed ? '[x] ' : '[ ] ') : `${idx}. `;
      const qty = item.quantity > 1 ? `${item.quantity}x ` : '';
      const note = item.note ? ` (${item.note})` : '';
      const opt = item.optional ? ' [Optional]' : '';
      const status =
        item.status !== 'ready'
          ? ` [${PACKING_ITEM_STATUS_META[item.status].label.toUpperCase()}]`
          : '';
      const remember = item.rememberNote ? ` — Remember: ${item.rememberNote}` : '';
      lines.push(`${tick}${qty}${item.name}${note}${opt}${status}${remember}`);
      idx += 1;
    });
    lines.push('');
  });

  if (template.notes.trim()) {
    lines.push(`Note: ${template.notes.trim()}`);
  }

  return lines.join('\n').trim();
}

export function exportPackingListAsPng(
  template: PackingTemplate,
  run?: PackingRun | null
): string {
  const width = 1080;
  const padding = 56;
  const unitLabel = getUnitName(template.unitId);
  const progress = computePackingProgress(template, run);

  // Group by container
  const groups = new Map<string, typeof template.items>();
  template.items.forEach((item) => {
    const key = item.container.trim() || DEFAULT_CONTAINER_LABEL;
    const list = groups.get(key) || [];
    list.push(item);
    groups.set(key, list);
  });

  const estimatedRows =
    template.items.length * 46 +
    groups.size * 48 +
    (template.doNotBring.length > 0 ? 115 : 0) +
    (template.notes.trim() ? 95 : 0);
  const height = Math.max(760, Math.min(2800, 290 + estimatedRows));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Background
  ctx.fillStyle = '#FAFAF7';
  ctx.fillRect(0, 0, width, height);

  // Header band
  ctx.fillStyle = '#0A0A0A';
  ctx.fillRect(0, 0, width, 184);

  // Yellow accent bar
  ctx.fillStyle = '#FFC20E';
  ctx.fillRect(0, 184, width, 8);

  // Header typography
  ctx.fillStyle = '#FFC20E';
  ctx.font = '700 18px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `SYNERGY HUB · ${unitLabel.toUpperCase()} · ${PACKING_EVENT_TYPE_LABELS[template.eventType].toUpperCase()}`,
    padding,
    56
  );

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 38px system-ui, -apple-system, sans-serif';
  ctx.fillText(template.title.slice(0, 42), padding, 110);

  ctx.fillStyle = '#D4D4D8';
  ctx.font = '500 20px system-ui, -apple-system, sans-serif';
  const sub = run
    ? `${progress.packedItems}/${progress.totalItems} items · ${progress.completedContainers}/${progress.totalContainers} bags ready${run.packingTime ? ` · ${run.packingTime}` : ''}`
    : `${progress.totalItems} items · ${progress.totalContainers} bags/containers`;
  ctx.fillText(sub, padding, 152);

  let y = 232;

  // Do not bring red banner
  if (template.doNotBring.length > 0) {
    ctx.fillStyle = '#FEF2F2';
    ctx.strokeStyle = '#DC2626';
    ctx.lineWidth = 2;
    ctx.fillRect(padding, y, width - padding * 2, 82);
    ctx.strokeRect(padding, y, width - padding * 2, 82);

    ctx.fillStyle = '#B91C1C';
    ctx.font = '800 18px system-ui, -apple-system, sans-serif';
    ctx.fillText('DO NOT BRING', padding + 20, y + 32);

    ctx.fillStyle = '#7F1D1D';
    ctx.font = '600 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(template.doNotBring.join(' · ').slice(0, 78), padding + 20, y + 62);
    y += 108;
  }

  // Container groups
  groups.forEach((items, container) => {
    if (y > height - 90) return;

    ctx.fillStyle = '#0A0A0A';
    ctx.font = '800 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(container.toUpperCase(), padding, y);
    y += 14;

    ctx.strokeStyle = '#E5E7EB';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padding, y);
    ctx.lineTo(width - padding, y);
    ctx.stroke();
    y += 30;

    items.forEach((item) => {
      if (y > height - 70) return;
      const packed = Boolean(run?.itemStates?.[item.id]?.packed);

      // Tick box
      ctx.strokeStyle = packed ? '#15803D' : '#0A0A0A';
      ctx.lineWidth = 2;
      ctx.strokeRect(padding, y - 18, 20, 20);
      if (packed) {
        ctx.fillStyle = '#15803D';
        ctx.fillRect(padding + 4, y - 14, 12, 12);
      }

      const qtyText = `${item.quantity}× `;
      ctx.fillStyle = '#0A0A0A';
      ctx.font = '700 21px system-ui, -apple-system, sans-serif';
      const label = `${qtyText}${item.name}${item.optional ? ' (Optional)' : ''}`;
      ctx.fillText(label.slice(0, 56), padding + 34, y);

      if (item.note || item.rememberNote || item.status !== 'ready') {
        const metaParts: string[] = [];
        if (item.status !== 'ready') {
          metaParts.push(`[${PACKING_ITEM_STATUS_META[item.status].label}]`);
        }
        if (item.note) metaParts.push(item.note);
        if (item.rememberNote) metaParts.push(`Remember: ${item.rememberNote}`);
        ctx.fillStyle = item.status !== 'ready' ? '#B45309' : '#52525B';
        ctx.font = '500 17px system-ui, -apple-system, sans-serif';
        ctx.fillText(metaParts.join(' · ').slice(0, 74), padding + 34, y + 22);
        y += 50;
      } else {
        y += 36;
      }
    });

    y += 16;
  });

  if (template.notes.trim() && y < height - 56) {
    ctx.fillStyle = '#52525B';
    ctx.font = '600 18px system-ui, -apple-system, sans-serif';
    ctx.fillText(`Note: ${template.notes.trim().slice(0, 86)}`, padding, height - 30);
  }

  return canvas.toDataURL('image/png');
}

export function exportPackingListAsPdf(
  template: PackingTemplate,
  run?: PackingRun | null
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 42;
  const unitLabel = getUnitName(template.unitId);
  const progress = computePackingProgress(template, run);

  // Header
  doc.setFillColor(10, 10, 10);
  doc.rect(0, 0, pageWidth, 88, 'F');
  doc.setFillColor(255, 194, 14);
  doc.rect(0, 88, pageWidth, 4, 'F');

  doc.setTextColor(255, 194, 14);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(
    `SYNERGY HUB · ${unitLabel.toUpperCase()} · ${PACKING_EVENT_TYPE_LABELS[template.eventType].toUpperCase()}`,
    margin,
    28
  );

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(template.title.slice(0, 58), margin, 54);

  doc.setTextColor(212, 212, 216);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(
    `${progress.totalItems} items · ${progress.totalContainers} bags/containers${run?.packingTime ? ` · Pack at ${run.packingTime}` : ''}${run?.packingVenue ? ` (${run.packingVenue})` : ''}`,
    margin,
    74
  );

  let y = 114;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 44) {
      doc.addPage();
      y = 48;
    }
  };

  if (template.doNotBring.length > 0) {
    ensureSpace(50);
    doc.setFillColor(254, 242, 242);
    doc.setDrawColor(220, 38, 38);
    doc.rect(margin, y, pageWidth - margin * 2, 42, 'FD');
    doc.setTextColor(185, 28, 28);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('DO NOT BRING', margin + 10, y + 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(template.doNotBring.join(', ').slice(0, 95), margin + 10, y + 32);
    y += 58;
  }

  const groups = new Map<string, typeof template.items>();
  template.items.forEach((item) => {
    const key = item.container.trim() || DEFAULT_CONTAINER_LABEL;
    const list = groups.get(key) || [];
    list.push(item);
    groups.set(key, list);
  });

  groups.forEach((items, container) => {
    ensureSpace(44);
    doc.setTextColor(10, 10, 10);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(container.toUpperCase(), margin, y);
    y += 6;
    doc.setDrawColor(220, 220, 220);
    doc.line(margin, y, pageWidth - margin, y);
    y += 16;

    items.forEach((item) => {
      ensureSpace(32);
      const packed = Boolean(run?.itemStates?.[item.id]?.packed);
      doc.setDrawColor(10, 10, 10);
      doc.rect(margin, y - 9, 10, 10);
      if (packed) {
        doc.setFillColor(21, 128, 61);
        doc.rect(margin + 2, y - 7, 6, 6, 'F');
      }

      doc.setTextColor(10, 10, 10);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      const mainLine = `${item.quantity}x ${item.name}${item.optional ? ' (Optional)' : ''}`;
      doc.text(mainLine.slice(0, 75), margin + 18, y);
      y += 13;

      const meta: string[] = [];
      if (item.status !== 'ready') meta.push(`[${PACKING_ITEM_STATUS_META[item.status].label}]`);
      if (item.note) meta.push(item.note);
      if (item.rememberNote) meta.push(`Remember: ${item.rememberNote}`);
      if (meta.length > 0) {
        doc.setTextColor(90, 90, 95);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.text(meta.join(' · ').slice(0, 92), margin + 18, y);
        y += 13;
      }
      y += 4;
    });

    y += 10;
  });

  if (template.notes.trim()) {
    ensureSpace(40);
    doc.setTextColor(70, 70, 75);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9.5);
    const wrapped = doc.splitTextToSize(`Note: ${template.notes.trim()}`, pageWidth - margin * 2);
    doc.text(wrapped, margin, y);
  }

  const safeSlug = template.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  doc.save(`${safeSlug || 'packing-list'}.pdf`);
}
