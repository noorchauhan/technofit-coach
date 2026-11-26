import { useState } from 'react';
import type { AnalysisDetail, InsightRecord } from '@stridewise/shared';
import { api, errorMessage } from '../api/client';

type Detailish = Omit<AnalysisDetail, 'athlete' | 'athleteId'> & { athleteId?: string };

/**
 * "Download PDF": a designed, vector report (not a print of this page). One of five designs is picked at
 * random each time, or the coach can choose one. Everything runs in the browser; nothing is uploaded.
 */
export function PdfButton({ d, firstName, insight, keypointsUrl }: { d: Detailish; firstName: string; insight: InsightRecord | null; keypointsUrl: string | null }) {
  const [busy, setBusy] = useState(false);
  const [choice, setChoice] = useState<string>('random');
  const [done, setDone] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [names, setNames] = useState<{ id: string; name: string }[]>([]);

  const make = async () => {
    setBusy(true);
    setErr(null);
    setDone(null);
    try {
      // the PDF code (pdf-lib, fonts) loads only when someone asks for a PDF
      const [{ buildModel }, tpl] = await Promise.all([import('./model'), import('./templates')]);
      if (!names.length) setNames(tpl.TEMPLATES);
      const kp = keypointsUrl ? await api.keypoints(keypointsUrl).catch(() => null) : null;
      const model = await buildModel(d, firstName, insight, kp);
      const id = choice === 'random' ? tpl.randomTemplate() : (choice as Parameters<typeof tpl.renderTemplate>[0]);
      const bytes = await tpl.renderTemplate(id, model);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${firstName || 'runner'}-running-form-${new Date(d.createdAt).toISOString().slice(0, 10)}.pdf`.replace(/\s+/g, '-').toLowerCase();
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setDone(tpl.TEMPLATES.find((x) => x.id === id)?.name ?? id);
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const list = names.length
    ? names
    : [
        { id: 'trackside', name: 'Trackside' },
        { id: 'night', name: 'Night session' },
        { id: 'editorial', name: 'Editorial' },
        { id: 'card', name: 'Coach card' },
        { id: 'lanes', name: 'Lanes' },
      ];
  return (
    <div className="pdf-action no-print">
      <div className="row">
        <button type="button" className="btn btn-primary" onClick={make} disabled={busy} aria-busy={busy}>
          {busy ? 'Making the PDF…' : 'Download PDF'}
        </button>
        <label className="pdf-design">
          <span className="visually-hidden">PDF design</span>
          <select value={choice} onChange={(e) => setChoice(e.target.value)} disabled={busy}>
            <option value="random">Any design</option>
            {list.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <span className="small" role="status" aria-live="polite">
        {err ? <span className="error-text">The PDF could not be made: {err}</span> : done ? `Made with the ${done} design.${choice === 'random' ? ' Download again for another.' : ''}` : ''}
      </span>
    </div>
  );
}
