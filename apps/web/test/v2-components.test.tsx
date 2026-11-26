import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import type { ReactElement } from 'react';
import { Chip, ListRow, Status, TabBar } from '../src/components/v2';

const html = (el: ReactElement, path = '/runs/1/summary') => renderToStaticMarkup(<MemoryRouter initialEntries={[path]}>{el}</MemoryRouter>);

describe('rebuild components', () => {
  it('Status always carries the word with the dot', () => {
    const h = html(<Status tone="outside" label="Slipping" />);
    expect(h).toContain('v2-dot-outside');
    expect(h).toContain('Slipping');
  });

  it('TabBar is a labelled nav of links; the active one has aria-current="page"', () => {
    const h = html(
      <TabBar
        ariaLabel="Run sections"
        items={[
          { label: 'Summary', to: '/runs/1/summary' },
          { label: 'Measures', to: '/runs/1/measures' },
        ]}
      />,
    );
    expect(h).toMatch(/<nav[^>]*aria-label="Run sections"/);
    expect(h).toMatch(/<a[^>]*aria-current="page"[^>]*>Summary<\/a>/);
    expect(h).not.toMatch(/aria-current="page"[^>]*>Measures/);
  });

  it('ListRow is a link with title, one detail line and one right-hand item', () => {
    const h = html(<ListRow to="/athletes/1" title="Runner" detail="Last run 12 Nov" status={{ tone: 'within', label: 'Improving' }} />);
    expect(h).toMatch(/^<a[^>]*href="\/athletes\/1"/);
    expect(h).toContain('Last run 12 Nov');
    expect(h).toContain('Improving'); // status text inside the accessible name
  });

  it('an expanding ListRow is a button with aria-expanded', () => {
    const h = html(<ListRow title="Arms" detail="2 in range" onClick={() => {}} expanded={false} />);
    expect(h).toMatch(/^<button[^>]*aria-expanded="false"/);
  });

  it('Chip is a radio with its count', () => {
    const h = html(<Chip label="Retest due" count={3} active onClick={() => {}} />);
    expect(h).toMatch(/role="radio"[^>]*aria-checked="true"/);
    expect(h).toContain('>3<');
  });
});
