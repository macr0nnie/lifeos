/** What a page shows until its data is there: that it is loading, or what went wrong and a way to try again. */
export function PageLoad({ title, problem }: { title: string; problem?: string }) {
  return (
    <div className="page">
      <h1>{title}</h1>
      {problem ? (
        <section className="card" role="alert" style={{ alignItems: 'flex-start' }}>
          <span>{problem}</span>
          <button className="btn" onClick={() => location.reload()}>Try again</button>
        </section>
      ) : <span className="sub">Loading…</span>}
    </div>
  );
}
