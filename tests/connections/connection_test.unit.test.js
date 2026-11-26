const fs = require("node:fs");
const path = require("node:path");
const execute = require("../../utils/connection_test");
const { SUCCESS, ERROR } = require("../../utils/consts");
const readFileSync = fs.readFileSync;

afterEach(() => jest.restoreAllMocks());

function script(source) {
  jest
    .spyOn(fs, "readFileSync")
    .mockImplementation((file, ...args) => (path.basename(String(file)) === "validationScript.js" ? source : readFileSync(file, ...args)));
}

test("returns a valid validator status", async () => {
  script('return { status: SUCCESS, message: "Success" };');
  expect(await execute("Mock", {})).toBe(SUCCESS);
});

test("preserves a structured validation failure", async () => {
  script('return { status: ERROR, message: "Credentials rejected" };');
  expect(await execute("Mock", {})).toBe(ERROR);
});

test.each(['throw new Error("Validation failed");', 'throw "String failure";', "return SUCCESS;", "return null;", 'return {status:"unexpected"};'])(
  "returns ERROR instead of undefined for invalid execution: %s",
  async (source) => {
    script(source);
    expect(await execute("Mock", {})).toBe(ERROR);
  },
);

test("reports a missing validation script as ERROR", async () => {
  expect(await execute("NoSuchConnectionValidator", {})).toBe(ERROR);
});
