describe("spreadsheet_data", () => {
  const suiteFixture = require("../helpers/local_action_fixtures");
  const { ExcelJS, run } = suiteFixture;

  test("spreadsheet read/update round trip preserves columns and empty sheets", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Sheet");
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
    const empty = await run(
      "spreadsheet_data",
      {
        file: "mock",
        sheet: "Sheet",
      },
      options,
    );
    expect(empty.result).toBe("SUCCESS");
    expect(empty.parameters.data).toEqual([]);
    sheet.addRow(["first", null, "third"]);
    const read = await run(
      "spreadsheet_data",
      {
        file: "mock",
        sheet: "Sheet",
      },
      options,
    );
    expect(read.parameters.data).toEqual([["first", null, "third"]]);
    await run(
      "spreadsheet_sheet_update",
      {
        file: "mock",
        sheet: "Sheet",
        data: read.parameters.data,
      },
      options,
    );
    expect(sheet.getCell("A1").value).toBe("first");
    expect(sheet.getCell("C1").value).toBe("third");
  });
});
