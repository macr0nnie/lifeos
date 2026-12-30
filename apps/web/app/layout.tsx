import type { Metadata, Viewport } from 'next';
import { GeistMono } from 'geist/font/mono';
import { GeistSans } from 'geist/font/sans';
import { colors, cssVars, FLAVORS, isLightTheme } from '@lifeos/ui';
import './globals.css';
import './sheets.css';

// Pages with a place in the sidebar get their title there.
export const metadata: Metadata = { applicationName: 'LifeOS' };
export const viewport: Viewport = {
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: colors('latte').base! },
    { media: '(prefers-color-scheme: dark)', color: colors('mocha').base! },
  ],
};

// Runs before paint: use the saved flavour, else follow the system setting (Latte when light, Mocha when dark).
const themeScript = `try{var t;try{t=localStorage.getItem('lifeos-theme')}catch(e){}if(!${JSON.stringify(FLAVORS)}.includes(t))t=matchMedia('(prefers-color-scheme: light)').matches?'latte':'mocha';document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="mocha" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <style>{FLAVORS.map((f) => `[data-theme=${f}]{color-scheme:${isLightTheme(f) ? 'light' : 'dark'};${cssVars(f)}}`).join(' ')}</style>
      </head>
      <body>{children}</body>
    </html>
  );
}
