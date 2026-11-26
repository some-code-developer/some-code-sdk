const { execute, SUCCESS, LOOP_END } = require("../helpers/integration");
const { isolateLoopState } = require("../helpers/loop_integration");
isolateLoopState("sequence");
test("persists progress across actual SDK executions", async () => {
  const parameters = { from: 7 };
  for (const value of [7, 8]) {
    expect(await execute("sequence", parameters)).toBe(SUCCESS);
    expect(parameters.sequence).toEqual(value);
  }
});
