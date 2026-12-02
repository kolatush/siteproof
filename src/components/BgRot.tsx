/** Sign-in background: photos crossfade with a slow zoom, 8 seconds each (still first photo for reduced motion). */
export const ROT = {
  contractor: ["/img/bg/con-2.webp", "/img/login/web-contractor.jpg", "/img/contractor-1.jpg", "/img/hero-build.jpg"],
  inspector: ["/img/bg/con-1.webp", "/img/inspector-1.jpg", "/img/inspector-2.jpg", "/img/login/app-login.jpg"],
};
export function BgRot({ imgs }: { imgs: string[] }) {
  return <div className="bgrot" aria-hidden="true">{imgs.map((u) => <i key={u} style={{ backgroundImage: `url(${u})` }} />)}</div>;
}
