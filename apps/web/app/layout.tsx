import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { GeistSans } from 'geist/font/sans';
import { AppearanceSync } from '@/components/AppearanceSync';
import { appearanceScript } from '@/lib/appearance';
import { colors, cssVars, FLAVORS, isLightTheme, LEGACY_THEME_ALIASES } from '@lifeos/ui';
import './globals.css';
import './sheets.css';
import './appearance.css';

const nunito = localFont({ src: '../public/fonts/nunitosans.ttf', weight: '200 1000', variable: '--font-nunito', display: 'swap', preload: false });
const dm = localFont({ src: '../public/fonts/dmsans.ttf', weight: '100 1000', variable: '--font-dm', display: 'swap', preload: false });
const manrope = localFont({ src: '../public/fonts/manrope.ttf', weight: '200 800', variable: '--font-manrope', display: 'swap', preload: false });
const jakarta = localFont({ src: '../public/fonts/plusjakartasans.ttf', weight: '200 800', variable: '--font-jakarta', display: 'swap', preload: false });
const lexend = localFont({ src: '../public/fonts/lexend.ttf', weight: '100 900', variable: '--font-lexend', display: 'swap', preload: false });
const journal = localFont({ src: '../public/fonts/lora.ttf', weight: '400 700', variable: '--font-journal', display: 'swap', preload: false });

// Only numbers and times use it, so it doesn't hold up the page the way geist/font/mono would.
const GeistMono = localFont({ src: '../node_modules/geist/dist/fonts/geist-mono/GeistMono-Variable.woff2', variable: '--font-geist-mono', weight: '100 900', preload: false, adjustFontFallback: false, fallback: ['ui-monospace', 'Roboto Mono', 'Menlo', 'monospace'] });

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
const themeScript = `try{var t;try{t=localStorage.getItem('lifeos-theme')}catch(e){}if(!${JSON.stringify(FLAVORS)}.includes(t))t=matchMedia('(prefers-color-scheme: light)').matches?'latte':'mocha';document.documentElement.dataset.theme=${JSON.stringify(LEGACY_THEME_ALIASES)}[t]||t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="mocha" className={`${GeistSans.variable} ${GeistMono.variable} ${nunito.variable} ${dm.variable} ${manrope.variable} ${jakarta.variable} ${lexend.variable} ${journal.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: appearanceScript }} />
        <style>{FLAVORS.map((f) => `[data-theme=${f}]{color-scheme:${isLightTheme(f) ? 'light' : 'dark'};${cssVars(f)}}`).join(' ')}</style>
      </head>
      <body><AppearanceSync />{children}</body>
    </html>
  );
}
