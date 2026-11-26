import { useEffect, useState } from 'react';
import { metricName, type BandRow } from '@stridewise/shared';
import { DEFAULT_BANDS } from '@stridewise/biomech';
import { api, errorMessage } from '../../api/client';
import { ErrorState, Loading, Notice } from '../../components/ui';
import { useAsync, useDocumentTitle } from '../../lib/useAsync';

const NUM: (keyof BandRow)[] = ['low', 'high', 'tolerance', 'pace_slope', 'evidence_weight'];
const NUM_LABEL: Record<string, string> = { low: 'Low', high: 'High', tolerance: 'Tolerance', pace_slope: 'Per km/h', evidence_weight: 'Weight' };

export function BandsPage() {
  useDocumentTitle('Reference ranges');
  const res = useAsync(() => api.adminBands(), []);
  const [rows, setRows] = useState<BandRow[]>([]);
  const [msg, setMsg] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (res.data) setRows(res.data.map((r) => ({ ...r })));
  }, [res.data]);

  const defaultFor = (r: BandRow) => DEFAULT_BANDS.find((d) => d.metric_key === r.metric_key && d.view === r.view) as BandRow | undefined;
  const isEdited = (r: BandRow) => {
    const o = res.data?.find((x) => x.metric_key === r.metric_key && x.view === r.view);
    return !!o && JSON.stringify(o) !== JSON.stringify(r);
  };
  const upd = (i: number, k: keyof BandRow, v: string) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: NUM.includes(k) ? (v === '' || v === '-' ? (v as unknown as number) : Number(v)) : v } : r)));

  const save = async () => {
    setMsg(null);
    const bad = rows.find((r) => NUM.some((k) => !Number.isFinite(Number(r[k]))) || Number(r.low) > Number(r.high));
    if (bad) {
      setMsg({ kind: 'error', text: `Check ${metricName(bad.metric_key)} (${bad.view}): numbers must be valid and low must not exceed high.` });
      return;
    }
    const norm = (r: BandRow) => ({ ...r, ...Object.fromEntries(NUM.map((k) => [k, Number(r[k])])) }) as BandRow;
    const changed = rows.map(norm).filter((r) => {
      const o = res.data?.find((x) => x.metric_key === r.metric_key && x.view === r.view);
      return !o || JSON.stringify(norm(o)) !== JSON.stringify(r);
    });
    if (!changed.length) {
      setMsg({ kind: 'info', text: 'Nothing has changed.' });
      return;
    }
    setBusy(true);
    try {
      const saved = await api.putBands(changed);
      res.setData(saved);
      setMsg({
        kind: 'info',
        text: `Saved ${changed.length} range${changed.length > 1 ? 's' : ''}. New analyses use them; saved reports keep the ranges they were judged with. Each change is in Activity.`,
      });
    } catch (e) {
      setMsg({ kind: 'error', text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="page" id="main">
      <header className="page-head">
        <div className="stack-2">
          <h1 className="page-title">Reference ranges</h1>
          <p className="small">
            Ranges are stored at 10 km/h and shift by “per km/h” for other paces. Within the range is “within”, up to one tolerance outside is “close”, beyond
            that “outside”. A blank direction word means that side is not penalised. Verified rows come from published studies;
            convention rows are starting defaults. Have a physiotherapist or biomechanist review them.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={save} disabled={busy || !rows.length}>
          {busy ? 'Saving…' : 'Save ranges'}
        </button>
      </header>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      {res.loading && <Loading />}
      {res.error && <ErrorState message={res.error} onRetry={res.reload} />}
      <div className="stack">
        {rows.map((r, i) => (
          <fieldset key={`${r.metric_key}-${r.view}`} className="card card-gap band-row">
            <legend className="heading">
              {metricName(r.metric_key)} <span className="small">· {r.view} view · {r.unit ?? ''}</span>{' '}
              <span className="chip">{r.source === 'verified' ? 'Verified' : 'Convention'}</span>
              {isEdited(r) && <span className="chip chip-volt">Not saved</span>}
            </legend>
            {defaultFor(r) && (
              <button type="button" className="link-btn small" onClick={() => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, ...defaultFor(r)! } : x)))}>
                Reset to default
              </button>
            )}
            <div className="band-grid">
              {NUM.map((k) => (
                <div className="field" key={k}>
                  <label htmlFor={`b-${i}-${k}`}>{NUM_LABEL[k]}</label>
                  <input id={`b-${i}-${k}`} inputMode="decimal" value={String(r[k] ?? '')} onChange={(e) => upd(i, k, e.target.value)} />
                </div>
              ))}
              <div className="field">
                <label htmlFor={`b-${i}-dl`}>Word when low</label>
                <input id={`b-${i}-dl`} value={r.direction_low} onChange={(e) => upd(i, 'direction_low', e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor={`b-${i}-dh`}>Word when high</label>
                <input id={`b-${i}-dh`} value={r.direction_high} onChange={(e) => upd(i, 'direction_high', e.target.value)} />
              </div>
            </div>
            <details>
              <summary className="small">Explanations used when the AI is off</summary>
              <div className="stack" style={{ marginTop: 'var(--space-4)' }}>
                {(['explain_within', 'explain_low', 'explain_high'] as const).map((k) => (
                  <div className="field" key={k}>
                    <label htmlFor={`b-${i}-${k}`}>{k === 'explain_within' ? 'Within range' : k === 'explain_low' ? 'Low' : 'High'}</label>
                    <textarea id={`b-${i}-${k}`} value={r[k]} maxLength={300} onChange={(e) => upd(i, k, e.target.value)} />
                  </div>
                ))}
              </div>
            </details>
          </fieldset>
        ))}
      </div>
    </main>
  );
}
