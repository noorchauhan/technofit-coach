/** Drills tab: the drill cards for this run, each naming the measure it targets. Nothing else. */
import { DrillsSection, chooseDrills } from '../../components/report';
import { useRun } from './context';

export function RunDrills() {
  const { d, insight } = useRun();
  const drills = chooseDrills(d, insight);
  if (!drills.length) return <p className="small">No drills for this {d.event === 'running' ? 'run' : 'jump'}: everything scored is in range.</p>;
  return <DrillsSection drills={drills} />;
}
