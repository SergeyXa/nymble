import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import type {
  Dictionary,
  DictionaryEntry,
  DictionaryResponse,
  SaveDictionary,
  SaveDictionaryEntry
} from "./types.js";

type StoredDictionaries = {
  dictionaries?: Dictionary[];
  entries?: DictionaryEntry[];
};

type NormalizedSaveDictionary = {
  id?: string;
  name: string;
  placeholderPrefix: string;
  placeholderSuffix: string;
  entries: NormalizedSaveEntry[];
};

type NormalizedSaveEntry = {
  id?: string;
  placeholder: string;
  values: string[];
};

export class DictionaryValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DictionaryValidationError";
  }
}

export class JsonDictionaryStore {
  constructor(private readonly filePath: string) {}

  async getDictionary(): Promise<DictionaryResponse> {
    await this.ensureFile();
    const raw = await readFile(this.filePath, "utf8");
    const parsed = JSON.parse(raw) as StoredDictionaries;
    return { dictionaries: normalizeStoredDictionaries(parsed) };
  }

  async saveDictionary(dictionaries: SaveDictionary[]): Promise<DictionaryResponse> {
    const normalized = normalizeSaveDictionaries(dictionaries);
    const next: DictionaryResponse = {
      dictionaries: normalized.map((dictionary, index) => ({
        id: dictionary.id || stableId(`dictionary:${dictionary.name}:${index}`),
        name: dictionary.name,
        placeholderPrefix: dictionary.placeholderPrefix,
        placeholderSuffix: dictionary.placeholderSuffix,
        entries: dictionary.entries.map((entry) => ({
          id: entry.id || stableId(`${dictionary.name}:${entry.placeholder}`),
          placeholder: entry.placeholder,
          values: entry.values.map((value, position) => ({
            id: stableId(`${dictionary.name}:${entry.placeholder}:${position}:${value}`),
            value,
            position
          }))
        }))
      }))
    };

    await this.writeDictionary(next);
    return next;
  }

  private async writeDictionary(dictionary: DictionaryResponse): Promise<void> {
    await mkdir(path.dirname(this.filePath), { recursive: true });
    const tempPath = `${this.filePath}.${process.pid}.tmp`;
    await writeFile(tempPath, `${JSON.stringify(dictionary, null, 2)}\n`, "utf8");
    await rename(tempPath, this.filePath);
  }

  private async ensureFile(): Promise<void> {
    try {
      await readFile(this.filePath, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }

      await mkdir(path.dirname(this.filePath), { recursive: true });
      await writeFile(
        this.filePath,
        JSON.stringify({ dictionaries: [{ id: stableId("dictionary:Default:0"), name: "Default", placeholderPrefix: "{", placeholderSuffix: "}", entries: [] }] }, null, 2) +
          "\n",
        "utf8"
      );
    }
  }
}

function normalizeSaveDictionaries(dictionaries: SaveDictionary[]): NormalizedSaveDictionary[] {
  const seen = new Set<string>();
  const result: NormalizedSaveDictionary[] = [];

  for (const [index, dictionary] of dictionaries.entries()) {
    const name = (dictionary.name || "").trim() || `Dictionary ${index + 1}`;
    const nameKey = name.toLocaleLowerCase();
    if (seen.has(nameKey)) {
      throw new DictionaryValidationError(`Duplicate dictionary name: ${name}`);
    }
    seen.add(nameKey);

    const placeholderPrefix = normalizeDelimiter(dictionary.placeholderPrefix, "{", "prefix", name);
    const placeholderSuffix = normalizeDelimiter(dictionary.placeholderSuffix, "}", "suffix", name);

    result.push({
      id: dictionary.id,
      name,
      placeholderPrefix,
      placeholderSuffix,
      entries: normalizeSaveEntries(dictionary.entries || [], name, placeholderPrefix, placeholderSuffix)
    });
  }

  if (!result.length) {
    result.push({ name: "Default", placeholderPrefix: "{", placeholderSuffix: "}", entries: [] });
  }

  return result;
}

function normalizeSaveEntries(
  entries: SaveDictionaryEntry[],
  dictionaryName: string,
  placeholderPrefix: string,
  placeholderSuffix: string
): NormalizedSaveEntry[] {
  const seen = new Set<string>();
  const result: NormalizedSaveEntry[] = [];

  for (const entry of entries) {
    const placeholder = (entry.placeholder || "").trim();
    if (!placeholder) {
      continue;
    }
    validatePlaceholder(placeholder, placeholderPrefix, placeholderSuffix);

    const key = placeholder.toLocaleLowerCase();
    if (seen.has(key)) {
      throw new DictionaryValidationError(`Duplicate placeholder in ${dictionaryName}: ${placeholder}`);
    }
    seen.add(key);

    const values = dedupeValues((entry.values || []).map(readSaveValue).filter(Boolean));
    result.push({ id: entry.id, placeholder, values });
  }

  return sortEntries(result);
}

function sortEntries(entries: NormalizedSaveEntry[]): NormalizedSaveEntry[] {
  return [...entries].sort((left, right) => left.placeholder.localeCompare(right.placeholder));
}

function normalizeStoredDictionaries(stored: StoredDictionaries): Dictionary[] {
  const dictionaries = stored.dictionaries?.length
    ? stored.dictionaries
    : [{
        id: stableId("dictionary:Default:0"),
        name: "Default",
        placeholderPrefix: "{",
        placeholderSuffix: "}",
        entries: stored.entries || []
      }];

  return dictionaries.map((dictionary, index) => {
    const name = (dictionary.name || "").trim() || `Dictionary ${index + 1}`;
    return {
      id: dictionary.id || stableId(`dictionary:${name}:${index}`),
      name,
      placeholderPrefix: normalizeStoredDelimiter(dictionary.placeholderPrefix, "{"),
      placeholderSuffix: normalizeStoredDelimiter(dictionary.placeholderSuffix, "}"),
      entries: normalizeStoredEntries(dictionary.entries || [], name)
    };
  });
}

function normalizeStoredEntries(entries: DictionaryEntry[], dictionaryName: string): DictionaryEntry[] {
  return entries
    .map((entry) => ({
      id: entry.id || stableId(`${dictionaryName}:${entry.placeholder}`),
      placeholder: entry.placeholder,
      values: [...(entry.values || [])]
        .sort((a, b) => a.position - b.position)
        .map((value, position) => ({
          id: value.id || stableId(`${dictionaryName}:${entry.placeholder}:${position}:${value.value}`),
          value: value.value,
          position
        }))
    }))
    .sort((left, right) => left.placeholder.localeCompare(right.placeholder));
}

function readSaveValue(value: string | { value: string }): string {
  return (typeof value === "string" ? value : value.value || "").trim();
}

function validatePlaceholder(placeholder: string, prefix: string, suffix: string): void {
  if (!placeholder.trim()) {
    throw new DictionaryValidationError("Placeholder cannot be empty");
  }
  if (placeholder.includes(prefix) || placeholder.includes(suffix) || /[\r\n]/.test(placeholder)) {
    throw new DictionaryValidationError(`Invalid placeholder: ${placeholder}`);
  }
}

function normalizeDelimiter(value: string | undefined, fallback: string, label: string, dictionaryName: string): string {
  const delimiter = value === undefined ? fallback : value;
  if (!delimiter || /[\r\n]/.test(delimiter) || delimiter.length > 16) {
    throw new DictionaryValidationError(`Invalid placeholder ${label} in ${dictionaryName}`);
  }
  return delimiter;
}

function normalizeStoredDelimiter(value: string | undefined, fallback: string): string {
  return value && !/[\r\n]/.test(value) ? value : fallback;
}

function dedupeValues(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const value of values) {
    if (!seen.has(value)) {
      seen.add(value);
      result.push(value);
    }
  }

  return result;
}

function stableId(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex").slice(0, 16);
}
