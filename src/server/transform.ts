import type { DictionaryEntry, PlaceholderSyntax, Replacement, TransformResult } from "./types.js";

type Candidate = {
  value: string;
  placeholder: string;
};

const defaultSyntax: PlaceholderSyntax = { placeholderPrefix: "{", placeholderSuffix: "}" };

export function depersonalize(text: string, entries: DictionaryEntry[], syntax: PlaceholderSyntax = defaultSyntax): TransformResult {
  const candidates = entries
    .flatMap((entry) => entry.values.map((value) => ({ value: value.value, placeholder: formatPlaceholder(entry.placeholder, syntax) })))
    .filter((candidate) => candidate.value.length > 0)
    .sort((a, b) => b.value.length - a.value.length);

  const replacements: Replacement[] = [];
  let resultText = "";
  let cursor = 0;
  const formattedPlaceholders = entries
    .map((entry) => formatPlaceholder(entry.placeholder, syntax))
    .sort((left, right) => right.length - left.length);

  while (cursor < text.length) {
    const existingPlaceholder = formattedPlaceholders.find((placeholder) =>
      text.slice(cursor, cursor + placeholder.length).toLocaleLowerCase() === placeholder.toLocaleLowerCase()
    );
    if (existingPlaceholder) {
      resultText += text.slice(cursor, cursor + existingPlaceholder.length);
      cursor += existingPlaceholder.length;
      continue;
    }

    const match = findCandidateAt(text, cursor, candidates);
    if (match) {
      const sourceText = text.slice(cursor, cursor + match.value.length);
      const resultStart = resultText.length;
      replacements.push({
        sourceText,
        replacementText: match.placeholder,
        placeholder: match.placeholder,
        start: cursor,
        end: cursor + match.value.length,
        resultStart,
        resultEnd: resultStart + match.placeholder.length
      });
      resultText += match.placeholder;
      cursor += match.value.length;
    } else {
      resultText += text[cursor];
      cursor += 1;
    }
  }

  return { resultText, replacements };
}

export function personalize(text: string, entries: DictionaryEntry[], syntax: PlaceholderSyntax = defaultSyntax): TransformResult {
  const primaryValues = new Map(
    entries
      .filter((entry) => entry.values[0]?.value)
      .map((entry) => [formatPlaceholder(entry.placeholder, syntax).toLocaleLowerCase(), entry] as const)
  );

  const replacements: Replacement[] = [];
  let resultText = "";
  let cursor = 0;

  const placeholderPattern = [...primaryValues.keys()]
    .sort((left, right) => right.length - left.length)
    .map(escapeRegExp)
    .join("|");
  if (!placeholderPattern) {
    return { resultText: text, replacements: [] };
  }

  for (const match of text.matchAll(new RegExp(placeholderPattern, "giu"))) {
    const placeholder = match[0];
    const offset = match.index;
    resultText += text.slice(cursor, offset);
    const entry = primaryValues.get(placeholder.toLocaleLowerCase());
    if (!entry) {
      resultText += placeholder;
      cursor = offset + placeholder.length;
      continue;
    }

    const replacementText = entry.values[0].value;
    const resultStart = resultText.length;
    replacements.push({
      sourceText: placeholder,
      replacementText,
      placeholder: formatPlaceholder(entry.placeholder, syntax),
      start: offset,
      end: offset + placeholder.length,
      resultStart,
      resultEnd: resultStart + replacementText.length
    });
    resultText += replacementText;
    cursor = offset + placeholder.length;
  }

  resultText += text.slice(cursor);

  return { resultText, replacements };
}

function formatPlaceholder(name: string, syntax: PlaceholderSyntax): string {
  return `${syntax.placeholderPrefix}${name}${syntax.placeholderSuffix}`;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function findCandidateAt(text: string, start: number, candidates: Candidate[]): Candidate | undefined {
  for (const candidate of candidates) {
    if (text.startsWith(candidate.value, start) && hasWholeWordBoundaries(text, start, candidate.value.length)) {
      return candidate;
    }
  }

  return undefined;
}

function hasWholeWordBoundaries(text: string, start: number, length: number): boolean {
  return !isWordChar(text[start - 1]) && !isWordChar(text[start + length]);
}

function isWordChar(char: string | undefined): boolean {
  return char !== undefined && /[\p{L}\p{N}_]/u.test(char);
}
