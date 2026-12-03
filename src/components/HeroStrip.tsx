/* Hero: sample stage updates scrolling across the screen (examples, not real projects). Same cards as the prototype. */
const STAGES: [string, string, string, string, string, number, string][] = [
  ["SP-LAG-2026-0001", "Verified", "done", "Stage 3: Blockwork to DPC and oversite", "Inspected by a COREN-registered engineer · 14 geotagged photos · 2 videos · 12 m from the site pin", 50, "3 of 6 stages done · ₦11,000,000 released by the escrow partner after your approval"],
  ["SP-ABJ-2026-0014", "Paid", "done", "Stage 2: Foundation and footings", "Inspected by a quantity surveyor · 11 geotagged photos · 1 video · 8 m from the site pin", 40, "2 of 5 stages done · ₦6,400,000 released to the contractor"],
  ["SP-LAG-2026-0022", "Inspection booked", "", "Stage 5: Roofing", "An independent inspector visits within 72 hours. Payment waits for the report.", 57, "4 of 7 stages done · stage 5 funded and held by the escrow partner"],
  ["SP-OGN-2026-0007", "Verified", "done", "Stage 1: Site clearing and setting out", "Inspected by a COREN-registered engineer · 9 geotagged photos · 1 video · 5 m from the site pin", 25, "1 of 4 stages done · ₦1,800,000 released after the owner approved"],
  ["SP-LAG-2026-0031", "Spot-check passed", "done", "Stage 4: Lintel and columns", "A second inspector visited unannounced and confirmed the report · 16 geotagged photos", 67, "4 of 6 stages done · the spot-check matched the first report"],
  ["SP-RIV-2026-0003", "Verified", "done", "Stage 6: Plastering and screeding", "Inspected by a quantity surveyor · 18 geotagged photos · 2 videos · 15 m from the site pin", 75, "6 of 8 stages done · ₦19,500,000 released by the escrow partner"],
  ["SP-ABJ-2026-0019", "Report ready", "", "Stage 3: Ground floor slab", "The owner reviews the photos and video, then approves or disputes the stage", 50, "3 of 6 stages · no money moves until the owner approves"],
];

function Card({ x, hide }: { x: (typeof STAGES)[number]; hide?: boolean }) {
  const [pid, chip, c, t, d, pct, foot] = x;
  return (
    <div className="herocard" aria-hidden={hide || undefined}>
      <div className="row between"><span className="pid">{pid}</span><span className={`chip ${c}`}>{chip}</span></div>
      <b>{t}</b>
      <div className="sm">{d}</div>
      <div className="bar"><i style={{ width: pct + "%" }} /></div>
      <div className="sm mute">{foot}</div>
    </div>
  );
}

export function HeroStrip() {
  return (
    <div className="herostrip" role="region" aria-label="Example stage updates (samples)" tabIndex={0}>
      <div className="herotrack">
        {STAGES.map((x) => <Card key={x[0]} x={x} />)}
        {STAGES.map((x) => <Card key={"d" + x[0]} x={x} hide />)}
      </div>
    </div>
  );
}
