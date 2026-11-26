const { execute, SUCCESS } = require("../helpers/integration");
test("writes the terminal bell through the SDK runtime", async () => {
  const write = jest.spyOn(process.stderr, "write").mockImplementation(() => true);
  try {
    expect(await execute("beep", {})).toBe(SUCCESS);
    expect(write).toHaveBeenCalledWith("\x07");
  } finally {
    write.mockRestore();
  }
});
