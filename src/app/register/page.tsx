import { ActionForm, Submit } from "@/components/ActionForm";
import { registerOwnerAction } from "@/app/actions";

export const metadata = { title: "Create an account" };

export default function Page() {
  return (
    <div className="wrap">
      <div className="signup">
      <div className="signup-photo" role="img" aria-label="An owner checking her build on a laptop at home"><p>Watch your build in Nigeria from your sofa.<small>Verified stage reports, photos and video, wherever you live.</small></p></div>
      <section className="card">
        <h1 style={{ marginBottom: 6 }}>Create an owner account</h1>
        <p className="sm mute">We check your NIN and BVN with the national registers. SiteProof approves new accounts before any money moves.</p>
        <ActionForm action={registerOwnerAction}>
          <div className="field"><label htmlFor="name">Full name</label><input id="name" name="name" autoComplete="name" required /></div>
          <div className="field"><label htmlFor="email">Email</label><input id="email" name="email" type="email" autoComplete="email" required /></div>
          <div className="field"><label htmlFor="phone">Phone (WhatsApp)</label><input id="phone" name="phone" type="tel" autoComplete="tel" required /></div>
          <div className="field"><label htmlFor="nin">NIN</label><input id="nin" name="nin" inputMode="numeric" maxLength={11} required /></div>
          <div className="field"><label htmlFor="bvn">BVN</label><input id="bvn" name="bvn" inputMode="numeric" maxLength={11} required /></div>
          <div className="field"><label htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete="new-password" required /><span className="hint">At least 8 characters, including a number.</span></div>
          <div className="field"><label htmlFor="password2">Repeat password</label><input id="password2" name="password2" type="password" autoComplete="new-password" required /></div>
          <Submit>Create account</Submit>
        </ActionForm>
      </section>
      </div>
    </div>
  );
}
