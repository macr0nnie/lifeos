import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'What happens with your data · LifeOS' };

const PARTS: { title: string; points: React.ReactNode[] }[] = [
  { title: 'Who can see it', points: [
    'Other people on this LifeOS can’t see anything you save.',
    <><b>The person who runs this LifeOS could.</b> The app doesn’t show them your things, and looking into the database shows only encrypted text. But LifeOS keeps the key on their computer, so that it can show you your data and reset your password, and with that key they could open it. Join only if you trust them.</>,
    'They can stop your account, and make a link to reset your password when you ask. LifeOS tells you when they made one.',
  ] },
  { title: 'What LifeOS doesn’t do', points: [
    'No ads, no tracking and no selling your data.',
    'No AI reads what you write.',
    'It never asks for the password of your bank or of any other app.',
  ] },
  { title: 'What leaves LifeOS', points: [
    'Nothing, until you use something that needs another website.',
    'Searching in Downtime sends the title you type to TMDB, Kitsu, Open Library, and RAWG or Wikidata. Following a price opens that shop’s page. These come from LifeOS, not from your device.',
    'Pictures of films, games and products, and videos you play, load straight from their websites, so those can see your internet address.',
    'An app you connect, such as Google Calendar, is contacted for you until you disconnect it. Its key is stored encrypted.',
    'The Android app, if you connect it, sends the health numbers and screen time you allow on the phone. They go only to this LifeOS.',
  ] },
  { title: 'How it is kept', points: [
    'What you write, your names, amounts, health numbers and uploaded files are stored encrypted. The key is not in the database.',
    'What LifeOS needs for finding and sorting is not encrypted: dates, which kind of thing something is, whether it is done, how often it repeats, what belongs together, and your XP.',
    'Your password is stored scrambled, so nobody can read it from the database, and the secret part of a passkey is never sent to LifeOS.',
    'Backups are made every day and old ones are deleted, usually within a month.',
  ] },
  { title: 'What you can do', points: [
    'Download everything you saved, at any time.',
    'See where you’re signed in, and sign a device out.',
    'Delete your account with everything in it. Backups keep a copy until they are replaced.',
  ] },
];

export default function PrivacyPage() {
  return (
    <main className="welcome">
      <article className="card privacy">
        <h1>What happens with your data</h1>
        {PARTS.map((p) => <section key={p.title}><h2>{p.title}</h2><ul>{p.points.map((t, i) => <li key={i}>{t}</li>)}</ul></section>)}
        <p className="sub">You find all of this under your name → Your account. <Link href="/">Back to LifeOS</Link></p>
      </article>
    </main>
  );
}
