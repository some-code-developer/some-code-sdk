const { execute, SUCCESS, ERROR } = require("../helpers/integration");
test("waits for a real near-future schedule through the SDK runner", async () => {
  const start = new Date(Date.now() + 100);
  const parameters = {
    startAt: start.toISOString(),
    monthlyType: true,
    monthDayNo: start.getDate(),
    jan: true,
    feb: true,
    mar: true,
    apr: true,
    may: true,
    jun: true,
    jul: true,
    aug: true,
    sep: true,
    oct: true,
    nov: true,
    dec: true,
    wait: true,
  };
  expect(await execute("run_montly", parameters)).toBe(SUCCESS);
  expect(Date.now()).toBeGreaterThanOrEqual(start.getTime());
});
test("rejects invalid dates through the SDK runner", async () => {
  const parameters = { startAt: "invalid", startDateTime: "invalid", wait: false };
  expect(await execute("run_montly", parameters)).toBe(ERROR);
  expect(parameters.ExecutionMessage).toMatch(/Invalid start date time/);
});
