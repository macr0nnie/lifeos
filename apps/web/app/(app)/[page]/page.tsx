import { notFound } from 'next/navigation';
import { ComingSoon } from '@/components/ComingSoon';
import { NAV } from '@/lib/nav';

// Placeholder for every sidebar page until its milestone gives it a real route.
export default async function PlaceholderPage({ params }: { params: Promise<{ page: string }> }) {
  const { page } = await params;
  const item = NAV.flatMap((s) => s.items).find((i) => i.href === `/${page}`);
  if (!item) notFound();
  return <ComingSoon title={item.label} />;
}
