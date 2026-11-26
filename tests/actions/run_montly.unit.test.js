const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(path.resolve(__dirname, "../../actions/run_montly/actionScript.js"), "utf8");
const properties = require("../../actions/run_montly/properties.json");
const helpers = source.slice(source.indexOf("function isChecked"), source.indexOf("\ntry {"));
const monthNames = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const onlyMonth = (name) => Object.fromEntries(monthNames.map((month) => [month, month === name ? "true" : "false"]));

function parameters(overrides = {}) {
  return {
    startAt: "2026-01-01T09:00:00",
    monthlyType: "true",
    monthDayNo: "15",
    dayNo: "1",
    weekDay: "1",
    repeatType: "0",
    wait: "false",
    ...Object.fromEntries(monthNames.map((month) => [month, "true"])),
    ...overrides,
  };
}

function next(now, overrides = {}) {
  return vm.runInNewContext(
    `${helpers}\ngetNextExecution(now)`,
    {
      actionParameters: parameters(overrides),
      now: new Date(now),
    },
    { timeout: 1000 },
  );
}

test.each([
  ["2026-01-01T08:00:00", {}, "2026-01-15T09:00:00"],
  ["2026-01-15T09:00:00.500", {}, "2026-01-15T09:00:00"],
  ["2026-01-15T10:00:00", {}, "2026-02-15T09:00:00"],
  ["2026-01-31T10:00:00", { monthDayNo: "31" }, "2026-03-31T09:00:00"],
  ["2026-12-20T10:00:00", { ...onlyMonth("jan") }, "2027-01-15T09:00:00"],
  ["2026-01-01T08:00:00", { startAt: "2026-02-20T09:00:00" }, "2026-03-15T09:00:00"],
  ["2027-03-01T08:00:00", { ...onlyMonth("feb"), monthDayNo: "29" }, "2028-02-29T09:00:00"],
  ["2096-03-01T08:00:00", { ...onlyMonth("feb"), monthDayNo: "29" }, "2104-02-29T09:00:00"],
  ["2026-03-28T10:00:00", { monthDayNo: "30" }, "2026-03-30T09:00:00"],
  ["2026-01-01T08:00:00", { monthlyType: false, dayNo: "1", weekDay: "1" }, "2026-01-05T09:00:00"],
  ["2026-01-01T08:00:00", { monthlyType: "false", dayNo: "2", weekDay: "3" }, "2026-01-14T09:00:00"],
  ["2026-01-01T08:00:00", { monthlyType: "0", dayNo: "4", weekDay: "7" }, "2026-01-25T09:00:00"],
  ["2026-02-01T08:00:00", { monthlyType: false, dayNo: "5", weekDay: "1" }, "2026-02-23T09:00:00"],
  ["2026-03-01T08:00:00", { monthlyType: false, dayNo: "5", weekDay: "1" }, "2026-03-30T09:00:00"],
  ["2026-02-01T08:00:00", { monthlyType: false, dayNo: "5", weekDay: "8" }, "2026-02-28T09:00:00"],
  ["2028-02-01T08:00:00", { monthlyType: false, dayNo: "5", weekDay: "8" }, "2028-02-29T09:00:00"],
  ["2026-01-01T08:00:00", { monthlyType: false, dayNo: "3", weekDay: "8" }, "2026-01-03T09:00:00"],
])("schedules from %s with %p", (now, overrides, expected) => {
  expect(next(now, overrides).getTime()).toBe(new Date(expected).getTime());
});

test.each(["1", "2"])("honors repeat type %s within the selected date", (repeatType) => {
  const overrides = { repeatType, repeatEvery: repeatType === "1" ? "30" : "1", repeatStart: "10:00", repeatUntil: "12:00" };
  const expected = repeatType === "1" ? "2026-01-15T10:30:00" : "2026-01-15T11:00:00";
  expect(next("2026-01-15T10:10:00", overrides).getTime()).toBe(new Date(expected).getTime());
  expect(next("2026-01-15T12:01:00", overrides).getTime()).toBe(new Date("2026-02-15T10:00:00").getTime());
});

test("includes the end date and rejects executions beyond it", () => {
  const overrides = { useEndDate: true, endDate: "2026-01-15" };
  expect(next("2026-01-15T08:00:00", overrides).getTime()).toBe(new Date("2026-01-15T09:00:00").getTime());
  expect(() => next("2026-01-15T10:00:00", overrides)).toThrow(/No execution/);
});

test.each([
  { ...Object.fromEntries(monthNames.map((month) => [month, false])) },
  { ...onlyMonth("feb"), monthDayNo: "30" },
  { startAt: "bad" },
  { monthDayNo: "bad" },
  { monthDayNo: 0 },
  { monthDayNo: 32 },
  { monthlyType: false, dayNo: 6 },
  { monthlyType: false, weekDay: 9 },
  { repeatType: "3" },
  { repeatType: "1", repeatEvery: 0 },
  { repeatType: "2", repeatEvery: 1, repeatStart: "13:00", repeatUntil: "12:00" },
  { repeatType: "1", repeatEvery: 1, repeatStart: "25:00", repeatUntil: "12:00" },
  { useEndDate: "true", endDate: "bad" },
  { useEndDate: "true", endDate: "2026-02-30" },
])("rejects invalid configuration %p without hanging", (overrides) => {
  expect(() => next("2026-01-01T08:00:00", overrides)).toThrow();
});

async function execute(overrides = {}, paused = false) {
  let clock = new Date("2026-01-15T08:59:59").getTime();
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

test("waits until due", async () => {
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
  const { result, parameters } = await execute({ wait: "true" }, paused);
  expect(result).toBe("ERROR");
  expect(parameters.ExecutionMessage).toBe("Execution aborted");
});

test("uses only properties declared by properties.json", () => {
  const declared = new Set(properties.map((property) => property.name));
  for (const [, name] of source.matchAll(/actionParameters\.(\w+)/g)) expect(declared.has(name)).toBe(true);
});
