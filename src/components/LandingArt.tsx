/* Small brand icons for the public site (same drawings as the prototype). */
const C = { pin: "#d6127e", sea: "#bfe3ee", sea2: "#e3f3f8", ink: "#13242e", teal: "#0f4a5e", brick: "#c96a3b", brick2: "#a8551b", sand: "#f3e3c3" };

const I: Record<string, React.ReactNode> = {
  post:(<><rect x="12" y="8" width="40" height="48" rx="6" fill={C.sea2} stroke={C.teal} strokeWidth="3"/><path d="M20 22h24M20 32h24M20 42h14" stroke={C.teal} strokeWidth="3" strokeLinecap="round"/><circle cx="48" cy="48" r="11" fill={C.pin}/><path d="M48 42v12M42 48h12" stroke="#fff" strokeWidth="3" strokeLinecap="round"/></>),
  accept:(<><path d="M14 30c0-10 8-16 18-16s18 6 18 16" fill={C.sand} stroke={C.brick2} strokeWidth="3"/><rect x="10" y="28" width="44" height="7" rx="3" fill={C.brick2}/><path d="M20 46l8 8 16-16" fill="none" stroke={C.pin} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/></>),
  inspect:(<><rect x="18" y="6" width="28" height="52" rx="6" fill={C.ink}/><rect x="22" y="12" width="20" height="36" rx="3" fill={C.sea}/><circle cx="32" cy="27" r="7" fill="none" stroke={C.teal} strokeWidth="3"/><path d="M44 44c6-6 10-10 10-16a7 7 0 0 0-14 0c0 6 4 10 4 16z" fill={C.pin}/><circle cx="47" cy="28" r="3" fill="#fff"/></>),
  release:(<><rect x="8" y="22" width="48" height="32" rx="6" fill={C.teal}/><path d="M8 32h48" stroke={C.sea} strokeWidth="4"/><circle cx="44" cy="44" r="5" fill="#ffd36b"/><path d="M32 6v14M26 14l6 6 6-6" fill="none" stroke={C.pin} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/></>),
  escrow:(<><path d="M32 6l22 8v14c0 14-10 24-22 30C20 52 10 42 10 28V14z" fill={C.sea2} stroke={C.teal} strokeWidth="3"/><rect x="22" y="28" width="20" height="16" rx="3" fill={C.teal}/><path d="M26 28v-5a6 6 0 0 1 12 0v5" fill="none" stroke={C.teal} strokeWidth="3"/></>),
  id:(<><rect x="6" y="14" width="52" height="36" rx="6" fill={C.sea2} stroke={C.teal} strokeWidth="3"/><circle cx="22" cy="30" r="7" fill={C.brick}/><path d="M12 44c2-6 6-8 10-8s8 2 10 8" fill={C.brick}/><path d="M38 26h12M38 34h12M38 42h8" stroke={C.teal} strokeWidth="3" strokeLinecap="round"/></>),
  hat:(<><path d="M12 38c0-12 9-22 20-22s20 10 20 22" fill="#ffd36b" stroke={C.brick2} strokeWidth="3"/><path d="M32 16v12" stroke={C.brick2} strokeWidth="3"/><rect x="6" y="36" width="52" height="8" rx="4" fill={C.brick2}/><circle cx="48" cy="50" r="9" fill={C.pin}/><path d="M44 50l3 3 6-6" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round"/></>),
  camera:(<><rect x="6" y="18" width="44" height="32" rx="6" fill={C.teal}/><rect x="16" y="12" width="14" height="8" rx="2" fill={C.teal}/><circle cx="28" cy="34" r="9" fill={C.sea}/><circle cx="28" cy="34" r="4" fill={C.teal}/><path d="M50 30c5-5 8-8 8-13a7 7 0 0 0-14 0c0 5 3 8 6 13z" fill={C.pin}/><circle cx="51" cy="17" r="2.6" fill="#fff"/></>)};

export function StepIcon({ k }: { k: string }) {
  return <svg viewBox="0 0 64 64" width="56" height="56" aria-hidden="true" className="sicon">{I[k]}</svg>;
}

/** Placeholder QR code until the store listings exist. */
export function QrPlaceholder() {
  const out: React.ReactNode[] = [];
  const fin = (x: number, y: number) => out.push(
    <rect key={"f" + x + y} x={x} y={y} width="7" height="7" fill="#13242e" />, <rect key={"g" + x + y} x={x + 1} y={y + 1} width="5" height="5" fill="#fff" />, <rect key={"h" + x + y} x={x + 2} y={y + 2} width="3" height="3" fill="#13242e" />);
  fin(0, 0); fin(14, 0); fin(0, 14);
  let h = 7;
  for (let y = 0; y < 21; y++) for (let x = 0; x < 21; x++) {
    if ((x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12)) continue;
    h = (h * 1103515245 + 12345) & 0x7fffffff;
    if (h % 3 === 0) out.push(<rect key={x + "-" + y} x={x} y={y} width="1" height="1" fill="#13242e" />);
  }
  return <svg className="qr" viewBox="0 0 21 21" role="img" aria-label="QR code placeholder for the app download">{out}</svg>;
}
