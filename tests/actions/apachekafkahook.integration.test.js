const { execute, SUCCESS } = require("../helpers/integration");
test("returns success when invoked by the workflow runtime", async () => {
  const parameters = {};
  expect(await execute("apachekafkahook", parameters)).toBe(SUCCESS);
  expect(parameters.ExecutionResult).toBe(SUCCESS);
});
