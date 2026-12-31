import { Skeleton } from './Skeleton';

/** What a page shows until its data is there: its outline, or what went wrong and a way to try again. */
export function PageLoad({ title, problem }: { title: string; problem?: string }) {
  if (!problem) return <Skeleton />;
  return (
    <div className="page">
      <h1>{title}</h1>
      <section className="card" role="alert" style={{ alignItems: 'flex-start' }}>
        <span>{problem}</span>
        <button className="btn" onClick={() => location.reload()}>Try again</button>
      </section>
    </div>
  );
}
