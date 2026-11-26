const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const run = require("../helpers/run_action");
const source = fs.readFileSync(path.resolve(__dirname, "../../actions/run_daily/actionScript.js"), "utf8");
const helpers = source.slice(source.indexOf("function isChecked"), source.indexOf("\ntry {"));
function next(now, overrides = {}) {
  return vm.runInNewContext(
    helpers + "\ngetNextExecution(now)",
    {
      now: new Date(now),
      actionParameters: {
        startAt: "2026-01-06T09:00:00",
        everyDay: "2",
        repeatType: "0",
        ...overrides,
      },
    },
    {
      timeout: 1000,
    },
  );
}
test.each([
  ["2026-01-07T08:00:00", {}, "2026-01-08T09:00:00"],
  ["2026-01-06T09:00:00.500", {}, "2026-01-06T09:00:00"],
  ["2026-01-06T10:00:00", {}, "2026-01-08T09:00:00"],
  [
    "2026-12-31T10:00:00",
    {
      startAt: "2026-12-31T09:00:00",
      everyDay: 2,
    },
    "2027-01-02T09:00:00",
  ],
  [
    "2028-02-28T10:00:00",
    {
      startAt: "2028-02-28T09:00:00",
      everyDay: 1,
    },
    "2028-02-29T09:00:00",
  ],
  [
    "2026-03-28T10:00:00",
    {
      startAt: "2026-03-28T09:00:00",
      everyDay: 1,
    },
    "2026-03-29T09:00:00",
  ],
  [
    "2026-01-06T08:00:00",
    {
      startAt: "2026-01-10T09:00:00",
    },
    "2026-01-10T09:00:00",
  ],
])("anchors daily recurrence correctly from %s", (now, overrides, expected) => {
  expect(next(now, overrides).getTime()).toBe(new Date(expected).getTime());
});
test("supports numeric repeat types and respects daily windows", () => {
  const repeats = {
    repeatType: 1,
    repeatEvery: "30",
    repeatStart: "10:00",
    repeatUntil: "12:00",
  };
  expect(next("2026-01-06T10:01:00", repeats).getTime()).toBe(new Date("2026-01-06T10:30:00").getTime());
  expect(next("2026-01-06T12:01:00", repeats).getTime()).toBe(new Date("2026-01-08T10:00:00").getTime());
});
test.each([
  {
    everyDay: 0,
  },
  {
    everyDay: "invalid",
  },
  {
    repeatType: 1,
    repeatEvery: 0,
  },
  {
    repeatType: "invalid",
  },
  {
    useEndDate: true,
    endDate: "2026-02-30",
  },
  {
    useEndDate: true,
    endDate: "2026-01-05",
  },
])("rejects invalid daily schedules without looping: %p", (overrides) => {
  expect(() => next("2026-01-06T08:00:00", overrides)).toThrow();
});
