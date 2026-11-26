// Documentation
// https://github.com/exceljs/exceljs#interface

const ExcelJS = require("exceljs");

//NOTE: cleanPath function prevents access to the files or folders outside files directory
const { cleanPath } = require("./utils");

actionParameters.ExecutionResult = SUCCESS;
try {
  const fileName = cleanPath(actionParameters.file);

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(fileName);
  const worksheet = workbook.getWorksheet(actionParameters.sheet);
  if (!worksheet) throw new Error(`Sheet: "${actionParameters.sheet}" not found`);
  actionParameters.data = Array.from({ length: worksheet.rowCount }, (_, rowIndex) =>
    Array.from({ length: worksheet.columnCount }, (_, columnIndex) => worksheet.getRow(rowIndex + 1).getCell(columnIndex + 1).value),
  );
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
}
return actionParameters.ExecutionResult;
