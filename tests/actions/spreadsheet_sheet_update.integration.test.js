const ExcelJS = require("exceljs");
const { execute, temporaryDirectory, fs, path, SUCCESS, ERROR } = require("../helpers/integration");
const fixture = temporaryDirectory();
let file;
beforeEach(async () => {
  file = path.join(fixture.directory, "book.xlsx");
  const workbook = new ExcelJS.Workbook();
  workbook.addWorksheet("First").addRows([
    ["name", "count"],
    ["café", 0],
    [false, null],
  ]);
  workbook.addWorksheet("Second");
  await workbook.xlsx.writeFile(file);
});
async function reopen() {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(file);
  return workbook;
}

test("persists or reads a real XLSX workbook", async () => {
  const parameters = {
    file,
    sheet: "First",
    data: JSON.stringify([
      ["updated", 0],
      [false, "世界"],
    ]),
  };
  expect(await execute("spreadsheet_sheet_update", parameters)).toBe(SUCCESS);
  const sheet = (await reopen()).getWorksheet("First");
  expect([sheet.getRow(1).values.slice(1), sheet.getRow(2).values.slice(1)]).toEqual([
    ["updated", 0],
    [false, "世界"],
  ]);
});
test("reports a missing workbook", async () => {
  expect(await execute("spreadsheet_sheet_update", { file: path.join(fixture.directory, "missing.xlsx"), sheet: "First" })).toBe(ERROR);
});
