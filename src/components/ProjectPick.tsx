/* Project picker for pages that show one project at a time, like the prototype's. Plain GET form, no script needed. */
export function ProjectPick({ projects, current }: { projects: { id: string; code: string; name: string }[]; current: string }) {
  if (projects.length < 2) return null;
  return (
    <form className="row card" style={{ alignItems: "end", gap: 10 }}>
      <div className="field" style={{ margin: 0, flex: "1 1 260px" }}><label htmlFor="pick">Project</label><select id="pick" name="p" defaultValue={current}>{projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></div>
      <button className="btn alt">Show</button>
    </form>
  );
}
