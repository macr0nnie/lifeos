import { getMe } from '@/lib/server-api';
import { PageSettings } from './PageSettings';

export default async function PagesPage() {
  return <PageSettings isOwner={!!(await getMe())?.isOwner} />;
}
