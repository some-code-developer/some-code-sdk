const { execute, SUCCESS, ERROR } = require("../helpers/integration");
test("waits for a real near-future schedule through the SDK runner", async () => {
  const start = new Date(Date.now() + 100);
  const parameters = { startAt: start.toISOString(), everyDay: 1, wait: true };
  expect(await execute("run_daily", parameters)).toBe(SUCCESS);
  expect(Date.now()).toBeGreaterThanOrEqual(start.getTime());
});
test("rejects invalid dates through the SDK runner", async () => {
  const parameters = { startAt: "invalid", startDateTime: "invalid", wait: false };
  expect(await execute("run_daily", parameters)).toBe(ERROR);
  expect(parameters.ExecutionMessage).toMatch(/Invalid start date time/);
});
