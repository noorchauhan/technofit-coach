import { useState } from 'react';
import { Chip, ChipGroup, ListRow, SectionLabel, Status, TabBar } from '../components/v2';
import { useDocumentTitle } from '../lib/useAsync';

/** Admin-only demo of the rebuild components, used by the layout checks (44 px controls, no overflow). */
export function ComponentsLab() {
  useDocumentTitle('Components');
  const [chip, setChip] = useState('all');
  const [open, setOpen] = useState(false);
  return (
    <main className="page" id="main" data-testid="components-lab">
      <h1 className="page-title">Components</h1>
      <TabBar
        ariaLabel="Demo tabs"
        items={[
          { label: 'Summary', to: '/lab/components', end: true },
          { label: 'Measures', to: '/lab/components/measures' },
          { label: 'Video', to: '/lab/components/video' },
          { label: 'Drills', to: '/lab/components/drills' },
        ]}
      />
      <section className="card card-gap">
        <SectionLabel right="status">Status</SectionLabel>
        <div className="row">
          <Status tone="within" label="Improving" />
          <Status tone="close" label="No change" />
          <Status tone="outside" label="Slipping" />
          <Status tone="neutral" label="New" />
        </div>
      </section>
      <section className="card card-gap">
        <SectionLabel>Chips</SectionLabel>
        <ChipGroup label="Demo filter">
          <Chip label="All" count={12} active={chip === 'all'} onClick={() => setChip('all')} />
          <Chip label="Retest due" count={3} active={chip === 'retest'} onClick={() => setChip('retest')} />
          <Chip label="Not filmed" count={2} active={chip === 'new'} onClick={() => setChip('new')} />
        </ChipGroup>
      </section>
      <section className="card">
        <SectionLabel right="score">Rows</SectionLabel>
        <ListRow to="/lab/components" title="A row with a status" detail="One line of detail" status={{ tone: 'within', label: 'Improving' }} />
        <ListRow to="/lab/components" title="A row with a number" detail="Side · treadmill · good video" value={78} />
        <ListRow to="/lab/components" title="A selected row" detail="Selected on desktop" selected aside="mono text" />
        <ListRow title="A row that opens in place" detail="2 in range" onClick={() => setOpen((v) => !v)} expanded={open} />
        {open && <p className="small">Opened in place.</p>}
      </section>
      <TabBar
        ariaLabel="Demo bottom bar"
        bottom
        items={[
          { label: 'Athletes', to: '/lab/components', end: true },
          { label: 'Analyse', to: '/lab/components/analyse' },
          { label: 'Account', to: '/lab/components/account' },
        ]}
      />
    </main>
  );
}
