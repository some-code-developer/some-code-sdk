const { execute, SUCCESS, LOOP_END } = require("../helpers/integration");
const { isolateLoopState } = require("../helpers/loop_integration");
isolateLoopState("loop_array");
test("persists progress across actual SDK executions", async () => {
  const parameters = { data: ["first", "second"] };
  for (const value of ["first", "second"]) {
    expect(await execute("loop_array", parameters)).toBe(SUCCESS);
    expect(parameters.value).toEqual(value);
  }
  expect(await execute("loop_array", parameters)).toBe(LOOP_END);
  expect(await execute("loop_array", parameters)).toBe(SUCCESS);
  expect(parameters.value).toEqual("first");
});
