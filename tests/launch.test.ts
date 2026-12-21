import assert from "node:assert/strict";
import test from "node:test";
import { isEarly, launchBigDate, launchDayLabel, launchShortLabel, msUntilOpen, parseLaunchConfig } from "../src/lib/launch.ts";

const JAN_11 = "2027-01-11T00:00:00-08:00";
const opens = Date.parse(JAN_11);

test("no launch time means the site is open", () => {
  const config = parseLaunchConfig(undefined, undefined);
  assert.deepEqual(config, { launchAt: null, mode: "auto" });
  assert.equal(isEarly(config, Date.now()), false);
  assert.equal(msUntilOpen(config, Date.now()), null);
});

test("auto mode follows the date, to the millisecond", () => {
  const config = parseLaunchConfig(JAN_11, "");
  assert.equal(isEarly(config, opens - 1), true);
  assert.equal(isEarly(config, opens), false);
  assert.equal(isEarly(config, opens + 86_400_000), false);
  assert.equal(msUntilOpen(config, opens - 5000), 5000);
  assert.equal(msUntilOpen(config, opens), null);
});

test("early and open override the date", () => {
  assert.equal(isEarly(parseLaunchConfig(JAN_11, "early"), opens + 86_400_000), true);
  assert.equal(isEarly(parseLaunchConfig(JAN_11, " OPEN "), opens - 86_400_000), false);
  assert.equal(isEarly(parseLaunchConfig(undefined, "early"), 0), true);
  assert.equal(msUntilOpen(parseLaunchConfig(JAN_11, "early"), opens - 1), null);
  // A typo in the mode is "auto", never a surprise "open".
  assert.equal(parseLaunchConfig(JAN_11, "erly").mode, "auto");
});

test("a time without an offset, or a bad one, is ignored", () => {
  assert.equal(parseLaunchConfig("2027-01-11T00:00:00", undefined).launchAt, null);
  assert.equal(parseLaunchConfig("2027-01-11", undefined).launchAt, null);
  assert.equal(parseLaunchConfig("Jan 11", undefined).launchAt, null);
  assert.equal(parseLaunchConfig("2027-01-11T08:00:00Z", undefined).launchAt, opens);
});

test("labels use campus time", () => {
  const config = parseLaunchConfig(JAN_11, undefined);
  assert.equal(launchDayLabel(config), "Monday, January 11");
  assert.equal(launchShortLabel(config), "Jan 11");
  assert.equal(launchBigDate(config), "JAN 11");
  // Midnight Pacific is already Jan 11 in UTC too, but 11 PM Pacific on the 10th is the 11th in UTC.
  assert.equal(launchShortLabel(parseLaunchConfig("2027-01-10T23:00:00-08:00", undefined)), "Jan 10");
  const none = parseLaunchConfig(undefined, "early");
  assert.equal(launchDayLabel(none), "soon");
  assert.equal(launchBigDate(none), null);
});
