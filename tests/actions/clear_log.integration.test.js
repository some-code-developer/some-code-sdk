const { execute, SUCCESS, ERROR } = require("../helpers/integration");
// These runtime utilities are not provided by the standalone SDK.
// Keep the failure explicit instead of treating an unavailable operation as success.
test("reports the unavailable standalone SDK utility", async () => {
  const parameters = {};
  expect(await execute("clear_log", parameters)).toBe(ERROR);
  expect(parameters.ExecutionMessage).toMatch(/clearLogs is not a function/);
});
