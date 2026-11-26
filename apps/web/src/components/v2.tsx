/**
 * UX rebuild components (stridewise-ux-rebuild-pack/docs/COMPONENTS.md): TabBar, ListRow, Status, Chip.
 * Tokens only; every control at least 44 px tall; state is always a dot plus a word.
 */
import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';

export type Tone = 'within' | 'close' | 'outside' | 'neutral';

/** Dot plus a word. The word is required: never colour alone. */
export function Status({ tone, label, className }: { tone: Tone; label: string; className?: string }) {
  return (
    <span className={`v2-status ${className ?? ''}`}>
      <span className={`v2-dot v2-dot-${tone}`} aria-hidden="true" />
      {label}
    </span>
  );
}

/**
 * Sections of one thing (a run, the admin area, the phone bottom bar). Links, with aria-current on the active one.
 * `end` makes a tab match its exact path only.
 */
export function TabBar({ items, ariaLabel, bottom = false }: { items: { label: string; to: string; end?: boolean }[]; ariaLabel: string; bottom?: boolean }) {
  return (
    <nav className={`v2-tabs${bottom ? ' v2-tabs-bottom' : ''}`} aria-label={ariaLabel}>
      {items.map((it) => (
        <NavLink key={it.to} to={it.to} end={it.end} className={({ isActive }) => `v2-tab${isActive ? ' v2-tab-on' : ''}`}>
          {it.label}
        </NavLink>
      ))}
    </nav>
  );
}

type RowBase = {
  title: ReactNode;
  /** one line of detail, mono */
  detail?: ReactNode;
  /** one thing on the right: a status, a number, or short mono text */
  status?: { tone: Tone; label: string };
  value?: ReactNode;
  aside?: ReactNode;
  selected?: boolean;
  className?: string;
};

function RowInner({ title, detail, status, value, aside, chevron = true }: RowBase & { chevron?: boolean }) {
  return (
    <>
      <span className="v2-row-main">
        <span className="v2-row-title">{title}</span>
        {detail !== undefined && detail !== null && detail !== '' && <span className="v2-row-detail">{detail}</span>}
      </span>
      {status ? <Status tone={status.tone} label={status.label} /> : value !== undefined ? <span className="v2-row-value">{value}</span> : aside ? <span className="v2-row-aside">{aside}</span> : null}
      {chevron && <span className="v2-chev" aria-hidden="true" />}
    </>
  );
}

/** One item in a list that opens something: a link, or a button when it expands in place. */
export function ListRow(props: RowBase & ({ to: string; onClick?: undefined; expanded?: undefined } | { to?: undefined; onClick: () => void; expanded?: boolean })) {
  const cls = `v2-row${props.selected ? ' v2-row-on' : ''} ${props.className ?? ''}`;
  if (props.to !== undefined)
    return (
      <Link to={props.to} className={cls} aria-current={props.selected ? 'true' : undefined}>
        <RowInner {...props} />
      </Link>
    );
  return (
    <button type="button" className={cls} onClick={props.onClick} aria-expanded={props.expanded}>
      <RowInner {...props} chevron={props.expanded === undefined} />
      {props.expanded !== undefined && <span className={`v2-plus${props.expanded ? ' v2-plus-open' : ''}`} aria-hidden="true" />}
    </button>
  );
}

/** Filter chip: a pill with a count; one active per group (radio semantics). */
export function Chip({ label, count, active, onClick }: { label: string; count?: number; active: boolean; onClick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={active} className={`v2-chip${active ? ' v2-chip-on' : ''}`} onClick={onClick}>
      {label}
      {count !== undefined && <span className="v2-chip-count">{count}</span>}
    </button>
  );
}

export function ChipGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="v2-chips" role="radiogroup" aria-label={label}>
      {children}
    </div>
  );
}

/** Uppercase section label with an optional right-hand note. */
export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="v2-section-label">
      <span className="label">{children}</span>
      {right && <span className="v2-row-detail">{right}</span>}
    </div>
  );
}
