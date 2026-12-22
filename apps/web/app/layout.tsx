import type { Metadata } from 'next';
import { GeistMono } from 'geist/font/mono';
import { GeistSans } from 'geist/font/sans';
import { cssVars } from '@lifeos/ui';
import './globals.css';

export const metadata: Metadata = { title: 'LifeOS' };

// Runs before paint: use the saved flavour, else follow the system setting.
const themeScript = `try{var t=localStorage.getItem('lifeos-theme');if(!t)t=matchMedia('(prefers-color-scheme: light)').matches?'latte':'mocha';document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="mocha" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <style>{`[data-theme=mocha]{color-scheme:dark;${cssVars('mocha')}} [data-theme=latte]{color-scheme:light;${cssVars('latte')}}`}</style>
      </head>
      <body>{children}</body>
    </html>
  );
}
