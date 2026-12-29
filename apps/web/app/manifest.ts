import type { MetadataRoute } from 'next';
import { colors } from '@lifeos/ui';

// Lets a phone install LifeOS as an app (README, "Put it on your phone").
export default function manifest(): MetadataRoute.Manifest {
  const { base } = colors('mocha');
  return {
    id: '/',
    name: 'LifeOS',
    short_name: 'LifeOS',
    start_url: '/',
    display: 'standalone',
    background_color: base,
    theme_color: base,
    icons: [
      { src: '/icon1.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon2.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon2.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
