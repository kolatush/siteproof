import { describe, expect, it } from "vitest";
import { noteProject, noteTarget, pageLabel } from "@/lib/bellLinks";
import { inAppHref } from "@/domain/common";
import { N } from "@/lib/notices/catalog";

const projs = [
  { id: "p1", code: "SP-LAG-2026-0001", name: "4-bed bungalow, Ajah" },
  { id: "p2", code: "SP-LAG-2026-0002", name: "Duplex" },
  { id: "p3", code: "SP-LAG-2026-0003", name: "Duplex, Lekki" },
];

describe("alert bell links", () => {
  it("finds the project an alert is about by Project ID or name, preferring the longest name", () => {
    expect(noteProject("Stage 3 of 4-bed bungalow, Ajah is ready", projs)?.id).toBe("p1");
    expect(noteProject("Due date alert: SP-LAG-2026-0002 is due", projs)?.id).toBe("p2");
    expect(noteProject("Revised stages for Duplex, Lekki", projs)?.id).toBe("p3");
    expect(noteProject("We got your ticket", projs)).toBeNull();
  });

  it("opens the notice's own page first, then the project, then All alerts", () => {
    expect(noteTarget({ text: "Revise the stages for Duplex, Lekki", href: "/contractor/proposal" }, "contractor", projs, "/contractor/alerts").href).toBe("/contractor/proposal");
    expect(noteTarget({ text: "Review the stages for Duplex, Lekki", href: "/owner" }, "owner", projs, "/owner/alerts")).toEqual({ href: "/owner/projects/p3", label: "Open SP-LAG-2026-0003" });
    expect(noteTarget({ text: "We got your ticket TKT-0001: when is stage 2 funded?", href: null }, "owner", projs, "/owner/alerts")).toEqual({ href: "/owner/support", label: "Open support" });
    expect(noteTarget({ text: "Welcome to SiteProof", href: null }, "owner", projs, "/owner/alerts")).toEqual({ href: "/owner/alerts", label: "Open All alerts" });
    expect(noteTarget({ text: "Payment to confirm", href: "/admin/payments" }, "admin", projs).href).toBe("/admin/payments");
    expect(noteTarget({ text: "Something general", href: null }, "admin", projs).href).toBe("/admin");
  });

  it("labels the link by the page it opens", () => {
    expect(pageLabel("/admin/payments")).toBe("Open payments");
    expect(pageLabel("/owner/projects/p1#deal")).toBe("Open the project");
    expect(pageLabel("/owner")).toBe("Open dashboard");
  });

  it("never stores a link that carries a one-time token", () => {
    expect(inAppHref({ subject: "s", title: "t", body: "b", cta: { label: "Choose a new password", href: "https://x.test/reset/new?t=abc" } })).toBeNull();
    expect(inAppHref({ subject: "s", title: "t", body: "b", cta: { label: "Open payments", href: "/admin/payments" } })).toBe("/admin/payments");
    expect(inAppHref({ subject: "s", title: "t", body: "b" })).toBeNull();
    expect(Object.keys(N).length).toBeGreaterThan(0);
  });
});
