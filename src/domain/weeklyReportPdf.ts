import { jsPDF } from 'jspdf';
import type { KpiRecord, WeeklyUnitReport } from '../types/synergy';
import { computeKpiTrend } from './oversight';

export interface WeeklyReportPdfPayload {
  generatedAtIso: string;
  generatedByName: string;
  serviceLabel: string;
  unitReports: readonly WeeklyUnitReport[];
  hodKpis: readonly KpiRecord[];
}

export function buildWeeklyReportPdf(payload: WeeklyReportPdfPayload): jsPDF {
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const margin = 40;
  const contentWidth = pageWidth - margin * 2;
  let y = 40;

  // Header Banner (Synergy Hub Black + Yellow Accent)
  pdf.setFillColor(10, 10, 10);
  pdf.roundedRect(margin, y, contentWidth, 74, 12, 12, 'F');
  pdf.setFillColor(255, 194, 14);
  pdf.rect(margin, y + 68, contentWidth, 6, 'F');

  pdf.setTextColor(255, 194, 14);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.text('SYNERGY HUB · TECHNICAL TEAM MINISTRY', margin + 18, y + 24);

  pdf.setTextColor(255, 255, 255);
  pdf.setFontSize(18);
  pdf.text('Weekly Technical Team Readiness Report', margin + 18, y + 46);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(220, 220, 220);
  const dateOnly = payload.generatedAtIso.slice(0, 10);
  pdf.text(
    `Generated ${dateOnly} by ${payload.generatedByName} · Next service: ${payload.serviceLabel}`,
    margin + 18,
    y + 61,
  );

  y += 96;

  // Department KPIs Section (Leadership Summary)
  const activeHodKpis = payload.hodKpis.filter((k) => !k.isArchived);
  if (activeHodKpis.length > 0) {
    pdf.setTextColor(10, 10, 10);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.text('Department (HOD) KPIs', margin, y);
    y += 14;

    for (const kpi of activeHodKpis.slice(0, 5)) {
      const trend = computeKpiTrend(kpi);
      pdf.setFillColor(250, 250, 247);
      pdf.setDrawColor(230, 230, 225);
      pdf.roundedRect(margin, y, contentWidth, 34, 6, 6, 'FD');

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(10);
      pdf.setTextColor(10, 10, 10);
      pdf.text(kpi.title.slice(0, 62), margin + 12, y + 14);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.setTextColor(92, 92, 92);
      pdf.text(
        `Current: ${kpi.currentValue} / Target: ${kpi.target} (${trend.percent}%) · Trend: ${trend.deltaLabel}`,
        margin + 12,
        y + 27,
      );
      y += 42;
    }

    y += 8;
  }

  // Per-Unit Breakdown Section
  pdf.setTextColor(10, 10, 10);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  pdf.text('Unit Readiness, Duties & KPI Movement', margin, y);
  y += 14;

  for (const report of payload.unitReports) {
    if (y > 700) {
      pdf.addPage();
      y = 48;
    }

    const cardHeight = 68 + Math.min(report.kpiMovements.length, 3) * 15;
    pdf.setFillColor(255, 255, 255);
    pdf.setDrawColor(225, 225, 220);
    pdf.roundedRect(margin, y, contentWidth, cardHeight, 8, 8, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.setTextColor(10, 10, 10);
    pdf.text(report.unitName, margin + 14, y + 20);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.text(`Readiness: ${report.readinessPercent}%`, pageWidth - margin - 108, y + 20);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.setTextColor(92, 92, 92);
    pdf.text(
      `Lead: ${report.leadName} · Assigned duties: ${report.assignedDuties} · Unassigned gaps: ${report.unassignedDuties}`,
      margin + 14,
      y + 36,
    );
    pdf.text(
      `Checklist tasks done: ${report.completedChecklistTasks}/${report.totalChecklistTasks} · Average unit KPI progress: ${report.avgKpiProgressPercent}%`,
      margin + 14,
      y + 50,
    );

    let lineY = y + 66;
    for (const kpi of report.kpiMovements.slice(0, 3)) {
      const arrow = kpi.direction === 'up' ? '↑' : kpi.direction === 'down' ? '↓' : '→';
      pdf.setTextColor(10, 10, 10);
      pdf.setFontSize(8.5);
      pdf.text(
        `• ${kpi.title.slice(0, 52)}: ${kpi.currentValue} / ${kpi.target} (${arrow} ${kpi.deltaLabel})`,
        margin + 20,
        lineY,
      );
      lineY += 14;
    }

    y += cardHeight + 12;
  }

  // Footer
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(120, 120, 120);
  pdf.text(
    'Disciples Christian Network · Technical Team Ministry · Confidential Leadership Oversight Summary',
    margin,
    812,
  );

  return pdf;
}

export function downloadWeeklyReportPdf(payload: WeeklyReportPdfPayload): string {
  const pdf = buildWeeklyReportPdf(payload);
  const dateOnly = payload.generatedAtIso.slice(0, 10);
  const filename = `synergy-hub-weekly-report-${dateOnly}.pdf`;
  pdf.save(filename);
  return filename;
}
