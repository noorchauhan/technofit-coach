/** Video tab: the existing player, key-moment buttons and overlay controls. */
import { SkeletonStage } from '../../components/SkeletonStage';
import { useRun } from './context';

export function RunVideo() {
  const { d, kp, kpError } = useRun();
  return (
    <div className="stack-2">
      <SkeletonStage keypoints={kp} keyframes={d.keyframes} events={d.events} close={d.event !== 'running'} view={d.view} videoUrl={d.hasVideo ? `/api/analyses/${encodeURIComponent(d.id)}/video` : null} />
      {kpError && <span className="small">The skeleton could not be loaded: {kpError}</span>}
      {!d.hasVideo && <p className="small">The video was not kept for this {d.event === 'running' ? 'run' : 'jump'}, so the key moments show their stills and the skeleton.</p>}
    </div>
  );
}

