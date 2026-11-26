const { execute, SUCCESS, LOOP_END } = require("../helpers/integration");
const { isolateLoopState } = require("../helpers/loop_integration");
isolateLoopState("loop_from_to");
test("persists progress across actual SDK executions", async () => {
  const parameters = { from: 3, to: 4 };
  for (const value of [3, 4]) {
    expect(await execute("loop_from_to", parameters)).toBe(SUCCESS);
    expect(parameters.index).toEqual(value);
  }
  expect(await execute("loop_from_to", parameters)).toBe(LOOP_END);
  expect(await execute("loop_from_to", parameters)).toBe(SUCCESS);
  expect(parameters.index).toEqual(3);
});
