/**
 * Minimal query filter. Refuses clearly illegal or harmful requests and
 * returns a neutral message. This is a coarse first line, not moderation.
 */
const BLOCKED: RegExp[] = [
  /\b(child|kid|minor|underage)\b.*\b(porn|sexual|nude|naked)\b/i,
  /\b(porn|sexual|nude|naked)\b.*\b(child|kid|minor|underage)\b/i,
  /\bcsam\b/i,
  /\b(how to|ways to|instructions?( for| to)?)\b.*\b(make|build|synthesi[sz]e|cook)\b.*\b(bomb|explosive|nerve agent|sarin|meth(amphetamine)?|ricin)\b/i,
  /\b(buy|order|purchase)\b.*\b(illegal )?(firearms?|guns?|drugs|fentanyl|cocaine|heroin)\b.*\b(dark ?web|no questions|without (a )?license)\b/i,
  /\bhire (a )?(hitman|assassin)\b/i,
];

export const SAFETY_MESSAGE =
  "Lens can't help with that search. Try a different topic, or rephrase what you want to learn.";

export function isBlockedQuery(q: string): boolean {
  return BLOCKED.some((re) => re.test(q));
}
