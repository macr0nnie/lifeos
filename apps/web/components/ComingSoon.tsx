export function ComingSoon({ title }: { title: string }) {
  return (
    <div className="page">
      <h1>{title}</h1>
      <section className="card" style={{ maxWidth: 560 }}>
        <span className="lab">Not built yet</span>
        <p style={{ margin: 0 }}>The design for this page is on the mockup canvas; it gets built in a later milestone.</p>
      </section>
    </div>
  );
}
