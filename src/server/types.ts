export type DictionaryValue = {
  id: string;
  value: string;
  position: number;
};

export type DictionaryEntry = {
  id: string;
  placeholder: string;
  values: DictionaryValue[];
};

export type Dictionary = {
  id: string;
  name: string;
  placeholderPrefix: string;
  placeholderSuffix: string;
  entries: DictionaryEntry[];
};

export type SaveDictionaryEntry = {
  id?: string;
  placeholder: string;
  values: Array<string | { value: string }>;
};

export type SaveDictionary = {
  id?: string;
  name: string;
  placeholderPrefix?: string;
  placeholderSuffix?: string;
  entries: SaveDictionaryEntry[];
};

export type PlaceholderSyntax = {
  placeholderPrefix: string;
  placeholderSuffix: string;
};

export type DictionaryResponse = {
  dictionaries: Dictionary[];
};

export type TransformDirection = "depersonalize" | "personalize";

export type Replacement = {
  sourceText: string;
  replacementText: string;
  placeholder: string;
  start: number;
  end: number;
  resultStart: number;
  resultEnd: number;
};

export type TransformResponse = {
  resultText: string;
  replacements: Replacement[];
  leakFindings: LeakFinding[];
  warnings: string[];
  leakDetectionStatus: LeakDetectionStatus;
};

export type TransformResult = Pick<TransformResponse, "resultText" | "replacements">;

export type LeakFinding = {
  type: string;
  text: string;
  start: number;
  end: number;
  score: number;
  source: "presidio";
};

export type LeakDetectionStatus = "disabled" | "not-run" | "completed" | "unavailable";
