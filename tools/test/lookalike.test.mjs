// Names that imitate another publisher with lookalike letters are refused, as the app refuses them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lookalike } from "../check.mjs";

test("lookalike names are recognised", () => {
  assert.equal(lookalike("Еxample Studio"), true, "Cyrillic Е in a Latin name");
  assert.equal(lookalike("Exαmple"), true, "Greek alpha");
  assert.equal(lookalike("Ｅxample"), true, "full-width E");
  assert.equal(lookalike("Example Studio"), false);
  assert.equal(lookalike("Студия"), false, "wholly another script is fine");
  assert.equal(lookalike("Café Müller"), false, "accented Latin is fine");
  assert.equal(lookalike(undefined), false);
});

test("the same vectors as the app's", () => {
  for (const s of ["\u{1D404}xample", "Ⓔxample", "Exաmple", "Exaꓟple"]) assert.equal(lookalike(s), true, s);
});

test("phonetic and small-capital letters are refused", () => {
  for (const s of ["ᴏve Studio", "Vɪdeo", "ᴏᴠᴇ"]) assert.equal(lookalike(s), true, s);
});
