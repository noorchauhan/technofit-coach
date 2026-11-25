import { useEffect, useState, type FormEvent } from 'react';
import { ANTHROPIC_DEFAULT_MODEL, ANTHROPIC_MODELS, type Settings } from '@stridewise/shared';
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

const KEY_ENV = { openrouter: 'OPENROUTER_API_KEY', gemini: 'GEMINI_API_KEY', anthropic: 'ANTHROPIC_API_KEY' } as const;

export function SettingsPage() {
  useDocumentTitle('AI settings');
  const res = useAsync(() => api.settings(), []);
  const [s, setS] = useState<Settings | null>(null);
  const [msg, setMsg] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (res.data) setS({ llmProvider: res.data.llmProvider, llmModel: res.data.llmModel, visionEnabled: res.data.visionEnabled });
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

  const hasKey = s && res.data ? res.data.keys[s.llmProvider] : false;
  return (
    <main className="page page-form" id="main">
      <h1 className="page-title">AI settings</h1>
      <p className="small">
        The AI only writes the coaching notes from finished measurements. It never measures and never sees video. Without a key, reports use the explanations
        from the reference ranges.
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
          <p className="state">
            <span className={`dot ${hasKey ? 'dot-within' : 'dot-close'}`} aria-hidden="true" />
            {hasKey ? 'API key found on the server' : `No API key: set ${KEY_ENV[s.llmProvider]} in the server .env`}
          </p>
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
              <span className="small">Stored for a later version. Keyframes are not sent to the AI in this version.</span>
            </span>
          </label>
          <div>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Saving…' : 'Save settings'}
            </button>
          </div>
        </form>
      )}
    </main>
  );
}
