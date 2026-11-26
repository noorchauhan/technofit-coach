import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useAsync, useDocumentTitle } from '../lib/useAsync';

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="app">
      <header className="plainbar">
        <Link to="/" className="brand">
          Stridewise
        </Link>
      </header>
      <main className="page page-form info-page" id="main">
        <h1 className="page-title">{title}</h1>
        {children}
      </main>
    </div>
  );
}

function SupportLine() {
  const s = useAsync(() => api.support(), []);
  if (!s.data?.email) return <p>Contact the person who gave you your account.</p>;
  return (
    <p>
      Email <a href={`mailto:${s.data.email}`}>{s.data.email}</a>. Include the athlete’s first name and the date of the analysis, never passwords.
    </p>
  );
}

/** Help for coaches: filming, reading a report, confidence, support. Short on purpose. */
export function HelpPage() {
  useDocumentTitle('Help');
  return (
    <Shell title="Help">
      <section className="card card-gap">
        <h2 className="heading">Filming a good clip</h2>
        <ul>
          <li>Side view: phone square-on to the runner at hip height, 3 to 4 m away, held still.</li>
          <li>Slow motion if the phone has it (60 fps or more). Normal video works, but timing measures are less certain.</li>
          <li>Whole body in frame, feet included, for 8 to 15 seconds of steady running.</li>
          <li>One person in shot, even light, fitted clothing if possible.</li>
        </ul>
      </section>
      <section className="card card-gap">
        <h2 className="heading">Reading the report</h2>
        <ul>
          <li>Start with “In plain words” and the focus: that is the one thing to work on first.</li>
          <li>Each measure shows its value, the ideal range for the pace, and a word: within, close or outside.</li>
          <li>Confidence (high, medium, low) says how far to trust a value. Low-confidence measures never set the focus.</li>
          <li>Re-film after a training block, the same way, to see change over time.</li>
        </ul>
      </section>
      <section className="card card-gap">
        <h2 className="heading">What Stridewise is not</h2>
        <p>A coaching aid from one camera, not a medical device. It does not diagnose or predict injury. If a runner has pain, refer them to a physiotherapist.</p>
      </section>
      <section className="card card-gap">
        <h2 className="heading">Support</h2>
        <SupportLine />
        <p className="small">
          <Link to="/privacy">Privacy notice</Link>
        </p>
      </section>
    </Shell>
  );
}

/**
 * Privacy notice. Plain-language template of what the app actually does; the organisation running it should
 * have it reviewed (docs/GO_LIVE.md) and add its own name and contact.
 */
export function PrivacyPage() {
  useDocumentTitle('Privacy notice');
  return (
    <Shell title="Privacy notice">
      <section className="card card-gap">
        <h2 className="heading">What is stored</h2>
        <ul>
          <li>Coach accounts: name, email and a securely hashed password.</li>
          <li>Athletes: name, height, and optionally weight, date of birth, typical pace, goals and the coach’s notes.</li>
          <li>Each analysis: the measurements, the body landmark positions from the video, three still frames and the coaching notes.</li>
          <li>The video itself only when the coach chooses “keep the video”.</li>
        </ul>
      </section>
      <section className="card card-gap">
        <h2 className="heading">Who sees it</h2>
        <ul>
          <li>Only the coach who added the athlete. Administrators manage accounts but cannot open athletes or reports.</li>
          <li>A coach can share a report by link. The link shows the first name only, expires, and can be withdrawn.</li>
          <li>
            Coaching notes are written by an AI service from the measurements, the athlete’s goal and the coach’s notes, with names, emails and phone numbers
            removed. If the organisation turns on the photo check, the three still frames are sent too. The video is never sent.
          </li>
        </ul>
      </section>
      <section className="card card-gap">
        <h2 className="heading">Consent, age and your rights</h2>
        <ul>
          <li>An athlete is only added once they have agreed. Under 18, a parent or guardian must agree too.</li>
          <li>An athlete can ask their coach for a copy of their data, or to delete it. Deleting an athlete removes their analyses, files and share links.</li>
          <li>No advertising, no tracking and no analytics.</li>
        </ul>
      </section>
      <section className="card card-gap">
        <h2 className="heading">Contact</h2>
        <SupportLine />
      </section>
    </Shell>
  );
}
