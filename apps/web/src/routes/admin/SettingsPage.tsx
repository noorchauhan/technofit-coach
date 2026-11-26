import { useEffect, useState, type FormEvent } from 'react';
import { ANTHROPIC_DEFAULT_MODEL, ANTHROPIC_MODELS, type Settings, type KeyStatus } from '@stridewise/shared';
import type { z } from 'zod';
import type { settingsResponse } from '@stridewise/shared';
import { api, errorMessage } from '../../api/client';
import { ErrorState, Field, Loading, Notice, Segmented, SelectField } from '../../components/ui';
import { useAsync, useDocumentTitle } from '../../lib/useAsync';

const PROVIDER_LABEL = { openrouter: 'OpenRouter', gemini: 'Gemini', anthropic: 'Anthropic' } as const;
const OTHER = '__other__';

/** Anthropic: pick a Claude model from the list, or choose "Other" and type any model name. */
function ClaudeModelPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const known = ANTHROPIC_MODELS.some((m) => m.id === value);
  const [typing, setTyping] = useState(!!value && !known);
  const selected = typing ? OTHER : value || ANTHROPIC_DEFAULT_MODEL;
  const note = ANTHROPIC_MODELS.find((m) => m.id === selected)?.note;
  return (
    <div className="stack-2">
      <SelectField
        label="Claude model"
        value={selected}
        onChange={(e) => {
          if (e.target.value === OTHER) {
            setTyping(true);
            onChange(known || !value ? '' : value);
          } else {
            setTyping(false);
            onChange(e.target.value);
          }
        }}
        hint={typing ? undefined : note}
      >
        {ANTHROPIC_MODELS.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label}
            {m.id === ANTHROPIC_DEFAULT_MODEL ? ' (default)' : ''}
          </option>
        ))}
        <option value={OTHER}>Other: type a model name…</option>
      </SelectField>
      {typing && (
        <Field
          label="Model name"
          value={value}
          placeholder="claude-…"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => onChange(e.target.value)}
          hint="The exact model ID from Anthropic’s model list. An unknown name falls back to the rule-based notes and shows in the server log."
        />
      )}
    </div>
  );
}

type SettingsResponse = z.infer<typeof settingsResponse>;

/**
 * API key for the selected provider. Write-only: the server never sends a key back, only whether one is set,
 * where it comes from (saved here, or the server .env) and its last 4 characters.
 */
function ApiKeyCard({
  provider,
  status,
  onChanged,
}: {
  provider: Settings['llmProvider'];
  status: KeyStatus;
  onChanged: (r: SettingsResponse) => void;
}) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState<null | 'save' | 'test' | 'remove'>(null);
  const [msg, setMsg] = useState<{ kind: 'info' | 'warn' | 'error'; text: string } | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const label = PROVIDER_LABEL[provider];

  useEffect(() => {
    setKey('');
    setMsg(null);
    setConfirmRemove(false);
  }, [provider]);

  const run = async (kind: 'save' | 'test' | 'remove') => {
    setBusy(kind);
    setMsg(null);
    try {
      if (kind === 'save') {
        const r = await api.putApiKey(provider, key.trim());
        onChanged(r);
        setKey('');
        setMsg({ kind: 'info', text: `${label} key saved. Coaching notes will use it from the next report.` });
      } else if (kind === 'test') {
        const r = await api.testApiKey(provider, key.trim() || undefined);
        setMsg({ kind: r.ok ? 'info' : 'warn', text: r.message });
      } else {
        const r = await api.removeApiKey(provider);
        onChanged(r);
        setConfirmRemove(false);
        setMsg({ kind: 'info', text: r.keyInfo[provider].source === 'env' ? 'Saved key removed. The key from the server .env is used now.' : 'Saved key removed.' });
      }
    } catch (e) {
      setMsg({ kind: 'error', text: errorMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  const statusText = status.source === 'app'
    ? `Key saved in the app, ending ••••${status.last4}`
    : status.source === 'env'
      ? `Key from the server .env (${KEY_ENV[provider]}), ending ••••${status.last4}`
      : 'No key yet. Coaching notes use the rule-based text until one is added.';

  return (
    <section className="card card-gap" aria-labelledby="key-h">
      <h2 id="key-h" className="heading">
        {label} API key
      </h2>
      <p className="state">
        <span className={`dot ${status.set ? 'dot-within' : 'dot-close'}`} aria-hidden="true" />
        {statusText}
      </p>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (key.trim()) run('save');
        }}
      >
        <Field
          label={status.set ? 'Replace with a new key' : 'Paste API key'}
          type="password"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          placeholder={provider === 'anthropic' ? 'sk-ant-…' : provider === 'openrouter' ? 'sk-or-…' : 'AIza…'}
          hint="Stored encrypted on the server and never shown again. A key saved here is used instead of the one in .env."
        />
        <div className="row">
          <button type="submit" className="btn btn-primary" disabled={!key.trim() || busy !== null}>
            {busy === 'save' ? 'Saving…' : 'Save key'}
          </button>
          <button type="button" className="btn" disabled={busy !== null || (!key.trim() && !status.set)} onClick={() => run('test')}>
            {busy === 'test' ? 'Testing…' : key.trim() ? 'Test this key' : 'Test current key'}
          </button>
          {status.source === 'app' &&
            (!confirmRemove ? (
              <button type="button" className="btn btn-danger" disabled={busy !== null} onClick={() => setConfirmRemove(true)}>
                Remove saved key…
              </button>
            ) : (
              <>
                <button type="button" className="btn btn-danger" disabled={busy !== null} onClick={() => run('remove')}>
                  {busy === 'remove' ? 'Removing…' : 'Yes, remove it'}
                </button>
                <button type="button" className="btn btn-quiet" onClick={() => setConfirmRemove(false)}>
                  Keep it
                </button>
              </>
            ))}
        </div>
      </form>
      <div aria-live="polite">{msg && <Notice kind={msg.kind}>{msg.text}</Notice>}</div>
      <p className="small">Testing uses a free lookup at the provider (no tokens are used).</p>
    </section>
  );
}

const KEY_ENV = { openrouter: 'OPENROUTER_API_KEY', gemini: 'GEMINI_API_KEY', anthropic: 'ANTHROPIC_API_KEY' } as const;

export function SettingsPage() {
  useDocumentTitle('AI settings');
  const res = useAsync(() => api.settings(), []);
  const [s, setS] = useState<Settings | null>(null);
  const [msg, setMsg] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (res.data)
      setS({
        llmProvider: res.data.llmProvider,
        llmModel: res.data.llmModel,
        visionEnabled: res.data.visionEnabled,
        aiMonthlyLimitPerCoach: res.data.aiMonthlyLimitPerCoach,
        aiMonthlyLimitTotal: res.data.aiMonthlyLimitTotal,
      });
  }, [res.data]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!s) return;
    setBusy(true);
    setMsg(null);
    try {
      const model = s.llmModel.trim() || (s.llmProvider === 'anthropic' ? ANTHROPIC_DEFAULT_MODEL : '');
      const r = await api.putSettings({ ...s, llmModel: model });
      res.setData(r);
      setMsg({ kind: 'info', text: 'Saved. New coaching notes use these settings.' });
    } catch (err) {
      setMsg({ kind: 'error', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="page page-form" id="main">
      <h1 className="page-title">AI settings</h1>
      <p className="small">
        The AI writes the coaching notes from finished measurements. It never measures and never sees the video. Without a key, or over the monthly limit,
        reports use the explanations from the reference ranges. Prices change: check your provider’s pricing page (
        <a href="https://www.anthropic.com/pricing" target="_blank" rel="noreferrer noopener">
          Anthropic
        </a>
        ,{' '}
        <a href="https://ai.google.dev/pricing" target="_blank" rel="noreferrer noopener">
          Gemini
        </a>
        ,{' '}
        <a href="https://openrouter.ai/models" target="_blank" rel="noreferrer noopener">
          OpenRouter
        </a>
        ).
      </p>
      {res.loading && <Loading />}
      {res.error && <ErrorState message={res.error} onRetry={res.reload} />}
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      {s && res.data && (
        <form className="card card-gap" onSubmit={save}>
          <Segmented
            label="Provider"
            value={s.llmProvider}
            onChange={(v) =>
              setS({
                ...s,
                llmProvider: v,
                // a model name from another provider means nothing to Anthropic: start from the default
                llmModel: v === 'anthropic' && !s.llmModel.trim().startsWith('claude') ? ANTHROPIC_DEFAULT_MODEL : s.llmModel,
              })
            }
            options={(['openrouter', 'gemini', 'anthropic'] as const).map((p) => ({ value: p, label: PROVIDER_LABEL[p] }))}
          />
          {s.llmProvider === 'anthropic' ? (
            <ClaudeModelPicker value={s.llmModel} onChange={(v) => setS({ ...s, llmModel: v })} />
          ) : (
            <Field
              label="Model"
              value={s.llmModel}
              onChange={(e) => setS({ ...s, llmModel: e.target.value })}
              hint="The model name as the provider lists it. Pick one that supports structured JSON output."
            />
          )}
          <label className="check-row">
            <input type="checkbox" checked={s.visionEnabled} onChange={(e) => setS({ ...s, visionEnabled: e.target.checked })} />
            <span>
              Allow the vision check
              <br />
              <span className="small">
                Off by default. When on, the three key-moment photos (foot strike, midstance, toe-off) of the athlete are sent to the AI provider with the
                measurements, so the notes can add tentative observations such as arm swing. Only real video frames, never the video itself and never
                drawn figures. Numbers still come only from the measurements. Make sure your consent wording and privacy policy cover this before you turn it on.
              </span>
            </span>
          </label>
          <fieldset className="stack-2" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="label">Monthly AI limits</legend>
            <div className="form-grid">
              <Field
                label="Notes per coach per month"
                inputMode="numeric"
                value={String(s.aiMonthlyLimitPerCoach)}
                onChange={(e) => setS({ ...s, aiMonthlyLimitPerCoach: Math.max(0, Math.round(Number(e.target.value.replace(/\D/g, '')) || 0)) })}
                hint="0 means no limit."
              />
              <Field
                label="Notes for everyone per month"
                inputMode="numeric"
                value={String(s.aiMonthlyLimitTotal)}
                onChange={(e) => setS({ ...s, aiMonthlyLimitTotal: Math.max(0, Math.round(Number(e.target.value.replace(/\D/g, '')) || 0)) })}
                hint="Every report makes one paid AI call. Over a limit, notes are written from the reference ranges instead."
              />
            </div>
          </fieldset>
          <div>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Saving…' : 'Save settings'}
            </button>
          </div>
        </form>
      )}
      {s && res.data && (
        <ApiKeyCard provider={s.llmProvider} status={res.data.keyInfo[s.llmProvider]} onChanged={(r) => res.setData(r)} />
      )}
    </main>
  );
}
