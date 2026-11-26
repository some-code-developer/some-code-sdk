describe("spreadsheet_sheet_activate", () => {
  const suiteFixture = require("../helpers/local_action_fixtures");
  const { ExcelJS, run } = suiteFixture;

  test("worksheet activation uses tab position and reports missing sheets", async () => {
    const workbook = new ExcelJS.Workbook();
    for (const name of ["A", "B", "C"]) workbook.addWorksheet(name);
    workbook.removeWorksheet(1);
    workbook.xlsx.readFile = async () => {};
    workbook.xlsx.writeFile = async () => {};
    const options = {
      modules: {
        exceljs: {
          Workbook: function () {
            return workbook;
          },
        },
      },
    };
    expect(
      (
        await run(
          "spreadsheet_sheet_activate",
          {
            file: "mock",
            sheet: "C",
          },
          options,
        )
      ).result,
    ).toBe("SUCCESS");
    expect(workbook.views[0].activeTab).toBe(1);
    const missing = await run(
      "spreadsheet_sheet_activate",
      {
        file: "mock",
        sheet: "missing",
      },
      options,
    );
    expect(missing.parameters.ExecutionMessage).toMatch(/not found/);
  });
});
