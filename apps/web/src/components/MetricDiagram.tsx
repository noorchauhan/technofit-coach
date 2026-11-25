/** Simple definition diagrams. Line art in ink; the measured value is printed beside the angle. */
export function MetricDiagram({ metricKey, value }: { metricKey: string; value?: string }) {
  const v = value ?? '';
  const common = { viewBox: '0 0 326 190', role: 'img' as const };
  switch (metricKey) {
    case 'overstride_shank_angle':
    case 'overstride_distance':
      return (
        <div className="diagram">
          <svg {...common} aria-label="Diagram: the shin at landing compared with a vertical line; the angle between them is the shank angle">
            <line x1="20" y1="170" x2="306" y2="170" className="d-muted" strokeWidth="2" />
            <path d="M100 30 L130 100 L190 160" className="d-ink" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <path d="M190 160 L222 166" className="d-ink" strokeWidth="5" strokeLinecap="round" fill="none" />
            <line x1="190" y1="160" x2="190" y2="60" className="d-muted" strokeWidth="2" strokeDasharray="6 6" />
            <path d="M190 112 A48 48 0 0 0 158 124" className="d-ink" strokeWidth="2" fill="none" />
            <text x="196" y="96">{v}</text>
            <text x="92" y="24" className="t-muted">hip</text>
            <text x="104" y="110" className="t-muted">knee</text>
            <text x="206" y="150" className="t-muted">foot lands ahead</text>
          </svg>
        </div>
      );
    case 'knee_flexion_contact':
    case 'knee_flexion_stance_peak':
    case 'heel_kick':
      return (
        <div className="diagram">
          <svg {...common} aria-label="Diagram: thigh and shin meet at the knee; knee bend is how far the leg is from straight">
            <line x1="20" y1="170" x2="306" y2="170" className="d-muted" strokeWidth="2" />
            <path d="M150 24 L170 96 L150 166" className="d-ink" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <line x1="170" y1="96" x2="190" y2="168" className="d-muted" strokeWidth="2" strokeDasharray="6 6" />
            <path d="M176 120 A26 26 0 0 1 164 122" className="d-ink" strokeWidth="2" fill="none" />
            <text x="196" y="130">{v}</text>
            <text x="120" y="20" className="t-muted">hip</text>
            <text x="184" y="94" className="t-muted">knee</text>
            <text x="196" y="180" className="t-muted">straight leg line</text>
          </svg>
        </div>
      );
    case 'trunk_lean':
    case 'lateral_trunk_lean':
      return (
        <div className="diagram">
          <svg {...common} aria-label="Diagram: the line from hips to shoulders compared with vertical">
            <line x1="20" y1="170" x2="306" y2="170" className="d-muted" strokeWidth="2" />
            <line x1="160" y1="150" x2="160" y2="30" className="d-muted" strokeWidth="2" strokeDasharray="6 6" />
            <line x1="160" y1="150" x2="190" y2="40" className="d-ink" strokeWidth="5" strokeLinecap="round" />
            <path d="M160 100 A50 50 0 0 1 173 102" className="d-ink" strokeWidth="2" fill="none" />
            <text x="196" y="96">{v}</text>
            <text x="196" y="40" className="t-muted">shoulders</text>
            <text x="172" y="160" className="t-muted">hips</text>
          </svg>
        </div>
      );
    case 'vertical_oscillation':
      return (
        <div className="diagram">
          <svg {...common} aria-label="Diagram: the hips rise and fall on each step; the height difference is vertical oscillation">
            <path d="M20 90 Q 60 50 100 90 T 180 90 T 260 90 T 306 80" className="d-ink" strokeWidth="3" fill="none" />
            <line x1="40" y1="70" x2="120" y2="70" className="d-muted" strokeWidth="1.5" strokeDasharray="4 4" />
            <line x1="40" y1="90" x2="120" y2="90" className="d-muted" strokeWidth="1.5" strokeDasharray="4 4" />
            <text x="130" y="84">{v}</text>
            <text x="20" y="130" className="t-muted">hip height over a few steps</text>
          </svg>
        </div>
      );
    case 'foot_strike_angle':
    case 'foot_strike_pattern':
      return (
        <div className="diagram">
          <svg {...common} aria-label="Diagram: the line from heel to toe compared with the ground at landing">
            <line x1="20" y1="150" x2="306" y2="150" className="d-muted" strokeWidth="2" />
            <line x1="110" y1="148" x2="230" y2="118" className="d-ink" strokeWidth="5" strokeLinecap="round" />
            <path d="M170 150 A60 60 0 0 0 168 134" className="d-ink" strokeWidth="2" fill="none" />
            <text x="180" y="146">{v}</text>
            <text x="86" y="172" className="t-muted">heel</text>
            <text x="226" y="108" className="t-muted">toe</text>
          </svg>
        </div>
      );
    case 'pelvic_drop':
      return (
        <div className="diagram">
          <svg {...common} aria-label="Diagram from behind: the hip-to-hip line tilts as the swinging side drops">
            <line x1="100" y1="80" x2="226" y2="96" className="d-ink" strokeWidth="5" strokeLinecap="round" />
            <line x1="100" y1="80" x2="240" y2="80" className="d-muted" strokeWidth="2" strokeDasharray="6 6" />
            <line x1="110" y1="82" x2="110" y2="170" className="d-ink" strokeWidth="4" />
            <text x="236" y="112">{v}</text>
            <text x="60" y="180" className="t-muted">standing leg</text>
            <text x="200" y="60" className="t-muted">swing side drops</text>
          </svg>
        </div>
      );
    default:
      return null;
  }
}
