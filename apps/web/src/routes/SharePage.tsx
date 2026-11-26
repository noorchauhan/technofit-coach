import { useParams } from 'react-router-dom';
import { api } from '../api/client';
import { ErrorState, Loading } from '../components/ui';
import { ReportBody, ReportHeader } from '../components/report';
import { fmtDate, useAsync, useDocumentTitle } from '../lib/useAsync';
import { PdfButton } from '../pdf/PdfButton';

/** Public, read-only report from an expiring share link. First name only; no notes. */
export function SharePage() {
  const { token = '' } = useParams();
  const r = useAsync(() => api.sharedReport(token), [token]);
  useDocumentTitle(r.data ? `${r.data.athleteFirstName}’s running form` : 'Shared report');
  const d = r.data;
  return (
    <div className="app">
      <header className="plainbar">
        <span className="brand">Stridewise</span>
      </header>
      <main className="page" id="main">
        {r.loading && <Loading label="Loading the report" />}
        {r.error && (
          <ErrorState message={r.error.includes('not') || r.error.includes('Not') ? 'This link has expired or doesn’t exist. Ask your coach for a new one.' : r.error} />
        )}
        {d && (
          <>
            <ReportHeader
              d={d}
              title={`${d.athleteFirstName}’s ${d.view}-view analysis`}
              actions={
                <PdfButton d={d} firstName={d.athleteFirstName} insight={d.insight} keypointsUrl={d.hasKeypoints ? `/api/share/${encodeURIComponent(token)}/keypoints` : null}
                  apiBase={`/api/share/${encodeURIComponent(token)}`}
                />
              }
            />
            <ReportBody
              d={d}
              keypointsUrl={d.hasKeypoints ? `/api/share/${encodeURIComponent(token)}/keypoints` : null}
              insight={d.insight}
              insightLoading={false}
            />
            <p className="small">Shared by the athlete’s coach. This link expires {fmtDate(d.expiresAt)}.</p>
          </>
        )}
      </main>
    </div>
  );
}
