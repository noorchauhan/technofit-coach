import { useState } from 'react';
import type { AnalysisDetail, InsightRecord } from '@stridewise/shared';
import { api, errorMessage } from '../api/client';

type Detailish = Omit<AnalysisDetail, 'athlete' | 'athleteId'> & { athleteId?: string };

/**
 * "Download PDF": a designed, vector report (not a print of this page). The server picks which of the five
 * designs to use for each download; the browser draws it. Nothing is uploaded.
 */
export function PdfButton({ d, firstName, insight, keypointsUrl, apiBase }: { d: Detailish; firstName: string; insight: InsightRecord | null; keypointsUrl: string | null; apiBase: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const make = async () => {
    setBusy(true);
    setErr(null);
    try {
      // the PDF code (pdf-lib, fonts) loads only when someone asks for a PDF
      const [{ buildModel }, tpl, design] = await Promise.all([import('./model'), import('./templates'), api.pdfDesign(apiBase)]);
      const kp = keypointsUrl ? await api.keypoints(keypointsUrl).catch(() => null) : null;
      const model = await buildModel(d, firstName, insight, kp);
      const bytes = await tpl.renderTemplate(design.template, model);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${firstName || 'runner'}-running-form-${new Date(d.createdAt).toISOString().slice(0, 10)}.pdf`.replace(/\s+/g, '-').toLowerCase();
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pdf-action no-print">
      <button type="button" className="btn btn-primary" onClick={make} disabled={busy} aria-busy={busy}>
        {busy ? 'Making the PDF…' : 'Download PDF'}
      </button>
      <span className="small" role="status" aria-live="polite">
        {err ? <span className="error-text">The PDF could not be made: {err}</span> : ''}
      </span>
    </div>
  );
}
