const fs = require("node:fs");
const path = require("node:path");
const executeConnection = require("../../utils/connection_test");
const { execute, SUCCESS, ERROR } = require("./integration");

// Explicit opt-in: never infer permission to contact services from a local .env file.
const enabled = process.env.RUN_SERVICE_INTEGRATION_TESTS === "true";
let configuration;
if (enabled) {
  if (!process.env.SDK_INTEGRATION_CONFIG) throw new Error("Set SDK_INTEGRATION_CONFIG to a private JSON fixture file");
  configuration = JSON.parse(fs.readFileSync(path.resolve(process.env.SDK_INTEGRATION_CONFIG), "utf8"));
}
function serviceIntegration(kind, name) {
  const cases = enabled ? configuration[kind]?.[name] : undefined;
  if (enabled && cases !== undefined && (!Array.isArray(cases) || !cases.length))
    throw new Error(`Integration fixtures for ${kind}/${name} must be a non-empty array`);
  if (!cases) {
    test.skip(`${name}: requires explicit service opt-in and configured fixtures`, () => {});
    return;
  }
  cases.forEach((fixture, index) => {
    test(`${name}: configured service case ${index + 1}`, async () => {
      if (!fixture.parameters || !["SUCCESS", "ERROR"].includes(fixture.status))
        throw new Error(`Fixture ${kind}/${name}/${index} requires parameters and status (SUCCESS or ERROR)`);
      const expectedStatus = fixture.status === "SUCCESS" ? SUCCESS : ERROR;
      if (kind === "connections") {
        expect(await executeConnection(name, fixture.parameters)).toBe(expectedStatus);
      } else {
        // Require an explicit output assertion, including {} for operations with no output.
        if (!fixture.expected || typeof fixture.expected !== "object") throw new Error("Action fixture requires expected outputs");
        const parameters = structuredClone(fixture.parameters);
        expect(await execute(name, parameters, fixture.variables || {})).toBe(expectedStatus);
        expect(parameters).toMatchObject(fixture.expected);
      }
    }, 60000);
  });
}
module.exports = { serviceIntegration };
