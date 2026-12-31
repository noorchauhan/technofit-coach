import { useOutletContext } from 'react-router-dom';
import type { AnalysisDetail, AnalysisSummary, InsightRecord, KeypointsFileT, PlanStatus } from '@stridewise/shared';

/** Everything the run tabs share, loaded once by the run layout. */
export type RunCtx = {
  d: AnalysisDetail;
  insight: InsightRecord | null;
  insightLoading: boolean;
  insightError: string | null;
  loadInsight: (regenerate?: boolean) => void;
  /** the coach's plan and AI notes tries this month (null for admins or before it loads) */
  aiUsage: PlanStatus | null;
  /** 'site' when the last notes came from the ranges because AI notes are paused for everyone */
  aiLimit: 'plan' | 'site' | null;
  kp: KeypointsFileT | null;
  kpError: string | null;
  history: AnalysisSummary[];
  openShare: () => void;
};

export const useRun = () => useOutletContext<RunCtx>();

/** A calendar reminder (.ics) for the retest, so "Plan a retest" needs no server or email. */
export function downloadRetest(firstName: string, weeks: number, from = Date.now(), what = 'running form') {
  const d = new Date(from + weeks * 7 * 86400000);
  const day = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const next = new Date(d.getTime() + 86400000);
  const dayEnd = `${next.getFullYear()}${String(next.getMonth() + 1).padStart(2, '0')}${String(next.getDate()).padStart(2, '0')}`;
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Stridewise//Retest//EN',
    'BEGIN:VEVENT',
    `UID:retest-${day}-${Math.random().toString(36).slice(2)}@stridewise`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${day}`,
    `DTEND;VALUE=DATE:${dayEnd}`,
    `SUMMARY:Re-film ${firstName.replace(/[,;\\]/g, ' ')}: ${what} retest`,
    'DESCRIPTION:Film the same view the same way and compare with the last one.',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `retest-${firstName.toLowerCase().replace(/\W+/g, '-')}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
