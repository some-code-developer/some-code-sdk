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
  const parameters = { file, sheet: "First", sheet: "Second" };
  expect(await execute("spreadsheet_sheet_delete", parameters)).toBe(SUCCESS);
  expect((await reopen()).worksheets.map((sheet) => sheet.name)).toEqual(["First"]);
});
test("reports a missing workbook", async () => {
  expect(await execute("spreadsheet_sheet_delete", { file: path.join(fixture.directory, "missing.xlsx"), sheet: "First" })).toBe(ERROR);
});
