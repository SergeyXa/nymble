import assert from "node:assert/strict";
import test from "node:test";
import { depersonalize, personalize } from "../src/server/transform.js";
import type { DictionaryEntry, PlaceholderSyntax } from "../src/server/types.js";

const entries: DictionaryEntry[] = [
  {
    id: "person",
    placeholder: "person",
    values: [
      { id: "alex-morgan", value: "Alex Morgan", position: 0 },
      { id: "alex", value: "Alex", position: 1 }
    ]
  }
];

test("uses a dictionary's double-brace placeholder syntax in both directions", () => {
  const syntax: PlaceholderSyntax = { placeholderPrefix: "{{", placeholderSuffix: "}}" };

  assert.equal(depersonalize("Alex Morgan met {{person}}.", entries, syntax).resultText, "{{person}} met {{person}}.");
  assert.equal(personalize("Hello, {{person}}.", entries, syntax).resultText, "Hello, Alex Morgan.");
});

test("supports angle-bracket placeholders", () => {
  const syntax: PlaceholderSyntax = { placeholderPrefix: "<", placeholderSuffix: ">" };

  assert.equal(depersonalize("Alex joined.", entries, syntax).resultText, "<person> joined.");
  assert.equal(personalize("Welcome <PERSON>.", entries, syntax).resultText, "Welcome Alex Morgan.");
});
