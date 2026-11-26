const { execute, SUCCESS, ERROR } = require("../helpers/integration");
test("completes a zero-duration pause with real timers", async () => {
  expect(await execute("pause", { Pause: "00:00:00" })).toBe(SUCCESS);
});
test("reports a missing duration through the runtime", async () => {
  expect(await execute("pause", {})).toBe(ERROR);
});
