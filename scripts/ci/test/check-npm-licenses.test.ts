import { test } from "node:test";
import assert from "node:assert/strict";
import { checkLicenses, flattenPnpmLicenses, licenseAllowed } from "../check-npm-licenses.ts";

test("flattens pnpm licenses JSON (one row per version)", () => {
  const rows = flattenPnpmLicenses({
    MIT: [{ name: "a", versions: ["1.0.0", "2.0.0"], license: "MIT" }],
    "MIT OR Apache-2.0": [{ name: "b", versions: ["1.0.0"], license: "MIT OR Apache-2.0" }],
  });
  assert.deepEqual(rows, [
    { name: "a", version: "1.0.0", license: "MIT" },
    { name: "a", version: "2.0.0", license: "MIT" },
    { name: "b", version: "1.0.0", license: "MIT OR Apache-2.0" },
  ]);
  assert.throws(() => flattenPnpmLicenses([]));
});

test("allowed licenses and SPDX OR/AND expressions", () => {
  assert.equal(licenseAllowed("MIT", "x"), true);
  assert.equal(licenseAllowed("BlueOak-1.0.0", "x"), true);
  assert.equal(licenseAllowed("MIT OR Apache-2.0", "x"), true);
  assert.equal(licenseAllowed("(GPL-3.0-only OR MIT)", "x"), true);
  assert.equal(licenseAllowed("MIT AND ISC", "x"), true);
  assert.equal(licenseAllowed("MIT AND GPL-3.0-only", "x"), false);
});

test("forbidden and unknown licenses fail", () => {
  for (const l of ["GPL-3.0-only", "AGPL-3.0-or-later", "SSPL-1.0", "BUSL-1.1", "Unknown", ""])
    assert.equal(licenseAllowed(l, "x"), false, l);
});

test("package exceptions match exact names (and the sharp-libvips prefix) only", () => {
  assert.equal(licenseAllowed("MPL-2.0", "axe-core"), true);
  assert.equal(licenseAllowed("MPL-2.0", "some-other-mpl-lib"), false);
  assert.equal(licenseAllowed("OFL-1.1", "@fontsource/barlow-condensed"), true);
  assert.equal(licenseAllowed("CC-BY-4.0", "caniuse-lite"), true);
  assert.equal(licenseAllowed("LGPL-3.0-or-later", "@img/sharp-libvips-linux-x64"), true);
  assert.equal(licenseAllowed("LGPL-3.0-or-later", "@img/sharp-linux-x64"), false);
});

test("checkLicenses returns only the denied packages", () => {
  const denied = checkLicenses([
    { name: "ok", version: "1.0.0", license: "ISC" },
    { name: "bad", version: "2.0.0", license: "GPL-2.0-only" },
  ]);
  assert.deepEqual(denied, [{ name: "bad", version: "2.0.0", license: "GPL-2.0-only" }]);
});
