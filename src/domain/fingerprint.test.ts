import assert from "node:assert/strict";
import { test } from "node:test";
import { withoutComments } from "./fingerprint.ts";

test("comments and layout do not count as code", () => {
  const tidy = withoutComments("const a = 1; // one\n/* two\nlines */ const b = 2;", "typescript");
  assert.equal(tidy, withoutComments("const a=1;\n\n  const b = 2;", "typescript"));
});

test("two slashes inside a string are not a comment", () => {
  assert.match(withoutComments('const url = "https://a.example"; go();', "typescript"), /a\.example";go/);
  assert.match(withoutComments("const url = 'https://a.example'; go();", "typescript"), /a\.example';go/);
});

test("a Rust lifetime does not open a string", () => {
  assert.equal(withoutComments("fn f<'a>(x: &'a str) {} // gone\nfn g() {}", "rust"), "fnf<'a>(x:&'astr){}fng(){}");
  assert.equal(withoutComments("let q = '\"'; // gone", "rust"), "letq='\"';");
});
