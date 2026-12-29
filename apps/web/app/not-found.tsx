import Link from 'next/link';

export const metadata = { title: 'Not found · LifeOS' };

export default function NotFound() {
  return (
    <main className="page" style={{ alignItems: 'flex-start' }}>
      <h1>This page doesn&apos;t exist</h1>
      <span className="sub">The link may be old, or the address has a typo.</span>
      <Link className="btn p" href="/">Go to Home</Link>
    </main>
  );
}
