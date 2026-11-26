const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(path.resolve(__dirname, "../../actions/run_weekly/actionScript.js"), "utf8");
const properties = require("../../actions/run_weekly/properties.json");
const helpers = source.slice(source.indexOf("function isChecked"), source.indexOf("\ntry {"));

function parameters(overrides = {}) {
  return { startAt: "2026-01-05T09:00:00", everyWeek: "1", repeatType: "0", mon: "true", wait: "false", ...overrides };
}

function next(now, overrides = {}) {
  const context = { actionParameters: parameters(overrides), now: new Date(now) };
  return vm.runInNewContext(`${helpers}\ngetNextExecution(now)`, context, { timeout: 1000 });
}

test.each([
  ["2026-01-05T08:00:00", {}, "2026-01-05T09:00:00"],
  ["2026-01-05T09:00:00.500", {}, "2026-01-05T09:00:00"],
  ["2026-01-05T10:00:00", {}, "2026-01-12T09:00:00"],
  ["2026-01-12T08:00:00", { everyWeek: "2" }, "2026-01-19T09:00:00"],
  ["2026-01-06T08:00:00", { everyWeek: "7" }, "2026-02-23T09:00:00"],
  ["2026-01-06T08:00:00", { everyWeek: "31" }, "2026-08-10T09:00:00"],
  ["2026-01-06T08:00:00", { everyWeek: "2", wed: "1" }, "2026-01-07T09:00:00"],
  ["2026-01-05T08:00:00", { mon: false, tue: true, startAt: "2026-01-07T09:00:00" }, "2026-01-13T09:00:00"],
  ["2026-12-31T08:00:00", { startAt: "2026-12-28T09:00:00", everyWeek: "2" }, "2027-01-11T09:00:00"],
  ["2026-03-23T10:00:00", { startAt: "2026-03-16T09:00:00", everyWeek: "2" }, "2026-03-30T09:00:00"],
])("schedules from %s with %p", (now, overrides, expected) => {
  expect(next(now, overrides).getTime()).toBe(new Date(expected).getTime());
});

test.each(["1", "2"])("honors repeat type %s and its daily window", (repeatType) => {
  const overrides = { repeatType, repeatEvery: repeatType === "1" ? "30" : "1", repeatStart: "10:00", repeatUntil: "12:00" };
  const expected = repeatType === "1" ? "2026-01-05T10:30:00" : "2026-01-05T11:00:00";
  expect(next("2026-01-05T10:10:00", overrides).getTime()).toBe(new Date(expected).getTime());
  expect(next("2026-01-05T12:01:00", overrides).getTime()).toBe(new Date("2026-01-12T10:00:00").getTime());
});

test("includes the selected end date", () => {
  expect(next("2026-01-05T08:00:00", { useEndDate: true, endDate: "2026-01-05" }).getTime()).toBe(new Date("2026-01-05T09:00:00").getTime());
  expect(() => next("2026-01-05T10:00:00", { useEndDate: "true", endDate: "2026-01-05" })).toThrow(/No execution/);
});

test.each([
  { mon: false },
  { everyWeek: 0 },
  { everyWeek: "bad" },
  { everyWeek: 32 },
  { startAt: "bad" },
  { repeatType: "3" },
  { repeatType: "1", repeatEvery: 0 },
  { repeatType: "1", repeatEvery: 1, repeatStart: "25:00", repeatUntil: "12:00" },
  { repeatType: "1", repeatEvery: 1, repeatStart: "13:00", repeatUntil: "12:00" },
  { useEndDate: true, endDate: "bad" },
])("rejects invalid configuration %p without hanging", (overrides) => {
  expect(() => next("2026-01-05T08:00:00", overrides)).toThrow();
});

async function execute(overrides = {}, paused = false) {
  let clock = new Date("2026-01-05T08:59:59").getTime();
  const sleep = jest.fn(async (milliseconds) => {
    clock += milliseconds;
  });
  class Clock extends Date {
    constructor(...args) {
      super(...(args.length ? args : [clock]));
    }
    static now() {
      return clock;
    }
  }
  const context = {
    Date: Clock,
    require: (id) => (id === "timers/promises" ? { setTimeout: sleep } : require(id)),
    actionParameters: parameters(overrides),
    stepExecutionInfo: {},
    SUCCESS: "SUCCESS",
    ERROR: "ERROR",
    isPaused: paused,
    logger: { info() {}, error() {} },
  };
  const result = await vm.runInNewContext(`(async () => { ${source} })()`, context, { timeout: 1000 });
  return { result, sleep, parameters: context.actionParameters };
}

test("waits until due using the boolean checkbox value", async () => {
  const { result, sleep } = await execute({ wait: true });
  expect(result).toBe("SUCCESS");
  expect(sleep).toHaveBeenCalledTimes(1);
});

test("fails immediately when waiting is disabled", async () => {
  const { result, sleep } = await execute();
  expect(result).toBe("ERROR");
  expect(sleep).not.toHaveBeenCalled();
});

test.each([true, () => true])("honors cancellation %p", async (paused) => {
  const { result, parameters, sleep } = await execute({ wait: "true" }, paused);
  expect(result).toBe("ERROR");
  expect(parameters.ExecutionMessage).toBe("Execution aborted");
  expect(sleep).not.toHaveBeenCalled();
});

test("uses only properties declared by properties.json", () => {
  const declared = new Set(properties.map((property) => property.name));
  for (const [, name] of source.matchAll(/actionParameters\.(\w+)/g)) expect(declared.has(name)).toBe(true);
});

test("rejects impossible end dates", () => {
  expect(() => next("2026-02-27T08:00:00", { useEndDate: true, endDate: "2026-02-30" })).toThrow(/Invalid end date/);
});
