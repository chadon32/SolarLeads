export function formatName(name: string | null | undefined) {
  const entered = (name ?? "").trim().normalize("NFC");
  if (/\p{Lu}/u.test(entered)) return entered;
  return entered.replace(/(^|[\s'\u2019-])(\p{L}+)/gu, (match, separator: string, word: string) => {
    if (separator && /^(and|de|del|la|van|von|y)$/.test(word)) return match;
    return separator + word.charAt(0).toUpperCase() + word.slice(1);
  });
}
