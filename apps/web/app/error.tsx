'use client';

// Shown when a page cannot load its data, so an outage never looks like an empty account.
export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <div className="page" role="alert">
      <h1>This page could not load</h1>
      <p className="sub" style={{ margin: 0 }}>LifeOS could not reach its server or database. Nothing you saved is lost. Check that Docker is running, then try again.</p>
      <div><button className="btn p" onClick={retry}>Try again</button></div>
    </div>
  );
}
