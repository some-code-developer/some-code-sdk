const { execute, SUCCESS, ERROR } = require("../helpers/integration");
test("waits for a real near-future schedule through the SDK runner", async () => {
  const start = new Date(Date.now() + 100);
  const parameters = {
    startAt: start.toISOString(),
    everyWeek: 1,
    mon: true,
    tue: true,
    wed: true,
    thu: true,
    fri: true,
    sat: true,
    sun: true,
    wait: true,
  };
  expect(await execute("run_weekly", parameters)).toBe(SUCCESS);
  expect(Date.now()).toBeGreaterThanOrEqual(start.getTime());
});
test("rejects invalid dates through the SDK runner", async () => {
  const parameters = { startAt: "invalid", startDateTime: "invalid", wait: false };
  expect(await execute("run_weekly", parameters)).toBe(ERROR);
  expect(parameters.ExecutionMessage).toMatch(/Invalid start date time/);
});
