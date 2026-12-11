"use client";
import { useEffect, useRef, useState, type FormEvent, type ChangeEvent } from "react";
import { ActionForm, Submit } from "@/components/ActionForm";
import { inspectorAcceptAction } from "@/app/actions";

const DOC_ACCEPT = ".pdf,image/jpeg,image/png,.doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function setFile(input: HTMLInputElement | null, file: File) {
  if (!input) return;
  const dt = new DataTransfer();
  dt.items.add(file);
  input.files = dt.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function PhotoCapture() {
  const input = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [live, setLive] = useState(false);
  const [shot, setShot] = useState<string | null>(null);
  const [msg, setMsg] = useState("");

  const stop = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; setLive(false); };
  useEffect(() => stop, []);

  async function open() {
    setMsg("");
    if (!navigator.mediaDevices?.getUserMedia) { input.current?.click(); return; }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
      setLive(true);
      requestAnimationFrame(() => { if (video.current && stream.current) { video.current.srcObject = stream.current; video.current.play().catch(() => {}); } });
    } catch {
      setMsg("We couldn't open the camera. Allow camera access, or tap again to use your phone camera.");
      input.current?.click();
    }
  }

  function take() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext("2d")!.drawImage(v, 0, 0);
    c.toBlob((b) => {
      if (!b) return;
      setFile(input.current, new File([b], "profile-photo.jpg", { type: "image/jpeg" }));
      stop();
    }, "image/jpeg", 0.88);
  }

  function changed() {
    const f = input.current?.files?.[0];
    if (shot) URL.revokeObjectURL(shot);
    setShot(f ? URL.createObjectURL(f) : null);
  }

  return (
    <div className="field">
      <label htmlFor="photo">Profile photo <span className="reqtag">Required</span></label>
      <span className="hint">Take a clear photo of your face with the app camera. Uploads from the gallery aren&apos;t accepted.</span>
      <input ref={input} id="photo" name="photo" type="file" accept="image/*" capture="user" className="vh" tabIndex={-1} onChange={changed} />
      <div className="cam">
        {live ? <video ref={video} playsInline muted /> : shot ? <img className="shot" src={shot} alt="Your profile photo" /> : null}
        {live ? (
          <div className="docpick"><button type="button" className="btn act" onClick={take}>Take photo</button><button type="button" className="btn alt" onClick={stop}>Cancel</button></div>
        ) : (
          <button type="button" className={`btn ${shot ? "alt" : "act"}`} onClick={open}>{shot ? "Retake photo" : "Open camera and take photo"}</button>
        )}
        {msg ? <span className="hint">{msg}</span> : null}
      </div>
    </div>
  );
}

function DocField({ name, label, tag }: { name: string; label: string; tag: string }) {
  const [picked, setPicked] = useState("");
  const pick = (e: ChangeEvent<HTMLInputElement>, other: string, how: string) => {
    const f = e.target.files?.[0];
    const o = document.getElementById(other) as HTMLInputElement | null;
    if (f && o) o.value = "";
    setPicked(f ? `${how}: ${f.name}` : "");
  };
  return (
    <div className="field">
      <span className="lbl" id={`${name}_l`} style={{ fontWeight: 600 }}>{label} <span className="reqtag">{tag}</span></span>
      <div className="docpick" role="group" aria-labelledby={`${name}_l`}>
        <label className="btn alt small" htmlFor={name}>Choose from phone</label>
        <input id={name} name={name} type="file" accept={DOC_ACCEPT} className="vh" onChange={(e) => pick(e, `${name}_cam`, "Chosen")} />
        <label className="btn alt small" htmlFor={`${name}_cam`}>Scan with camera</label>
        <input id={`${name}_cam`} name={`${name}_cam`} type="file" accept="image/*" capture="environment" className="vh" onChange={(e) => pick(e, name, "Scanned")} />
        <span className="picked" aria-live="polite">{picked || "Nothing added yet."}</span>
      </div>
    </div>
  );
}

const has = (form: HTMLFormElement, n: string) => {
  const el = form.elements.namedItem(n) as HTMLInputElement | null;
  return !!el?.files?.length;
};

export function InspectorAcceptForm() {
  const [err, setErr] = useState("");
  function check(e: FormEvent<HTMLFormElement>) {
    const f = e.currentTarget;
    let m = "";
    if (!has(f, "photo")) m = "Take your profile photo with the app camera. It's compulsory.";
    else if (!has(f, "cred_id") && !has(f, "cred_id_cam")) m = "Add your government ID. It's compulsory.";
    else if (!has(f, "cred_cert") && !has(f, "cred_cert_cam")) m = "Add your degree, HND, OND or professional certificate. It's compulsory.";
    setErr(m);
    if (m) { e.preventDefault(); f.querySelector<HTMLElement>(".alert.warn")?.scrollIntoView({ block: "center" }); }
  }
  return (
    <ActionForm action={inspectorAcceptAction} onSubmit={check}>
      {err ? <div className="alert err" role="alert">{err}</div> : null}
      <div className="field"><label htmlFor="email">Email the invite was sent to</label><input id="email" name="email" type="email" required /></div>
      <div className="field"><label htmlFor="code">Invite code</label><input id="code" name="code" inputMode="numeric" maxLength={6} required /></div>
      <div className="field"><label htmlFor="username">Choose a username</label><input id="username" name="username" autoComplete="username" required /></div>
      <div className="field"><label htmlFor="password">Choose a password</label><input id="password" name="password" type="password" autoComplete="new-password" required /><span className="hint">At least 10 characters, including a number. Passwords found in public data breaches are refused.</span></div>
      <div className="field"><label htmlFor="password2">Repeat password</label><input id="password2" name="password2" type="password" autoComplete="new-password" required /></div>
      <div className="field"><label htmlFor="nin">NIN</label><input id="nin" name="nin" inputMode="numeric" maxLength={11} required /></div>
      <h2 style={{ margin: "18px 0 4px" }}>Profile photo</h2>
      <PhotoCapture />
      <h2 style={{ margin: "18px 0 4px" }}>Credentials</h2>
      <p className="sm"><b>Compulsory.</b> You can&apos;t submit without them. Choose a file from your phone (PDF, JPG, PNG or Word) or scan the document with your camera. SiteProof checks them before validating your account.</p>
      <DocField name="cred_id" label="Government ID (NIN slip, passport or driver's licence)" tag="Required" />
      <DocField name="cred_cert" label="Degree, HND, OND or professional certificate" tag="Required" />
      <DocField name="cred_coren" label="COREN certificate" tag="Required for COREN-registered engineers" />
      <h2 style={{ margin: "18px 0 4px" }}>Your details</h2>
      <div className="field"><label htmlFor="address">Home address</label><input id="address" name="address" required /></div>
      <div className="field"><label htmlFor="bank">Bank (for inspection fees)</label><input id="bank" name="bank" required /></div>
      <div className="field"><label htmlFor="account">Account number</label><input id="account" name="account" inputMode="numeric" maxLength={10} required /></div>
      <label className="check"><input type="checkbox" name="agree" /><span>I accept the inspector agreement: independent contractor, no relationship with any contractor I inspect, and honest reports.</span></label>
      <Submit>Submit for validation</Submit>
    </ActionForm>
  );
}
