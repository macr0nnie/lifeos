/** Empties a quick-add box at once, so the next item can be typed, and puts the text back if the save fails. */
export async function sendDraft(text: string, setDraft: (change: (now: string) => string) => void, save: (text: string) => Promise<unknown>) {
  setDraft(() => '');
  // Goes in front of anything typed since, so neither is lost.
  if (!(await save(text))) setDraft((now) => (now ? `${text} ${now}` : text));
}
