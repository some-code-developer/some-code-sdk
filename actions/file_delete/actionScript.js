const fs = require("node:fs");
const path = require("node:path");
const anymatch = require("anymatch");
const { cleanPath } = require("./utils");

actionParameters.ExecutionResult = SUCCESS;
try {
  if (typeof actionParameters.file !== "string" || !actionParameters.file.trim()) throw new Error("Missing file");
  const fileName = cleanPath(actionParameters.file);
  const directory = path.dirname(fileName);
  const mask = path.basename(fileName);
  const files = (await fs.promises.readdir(directory, { withFileTypes: true })).filter(
    (entry) => (entry.isFile() || entry.isSymbolicLink()) && anymatch(mask, entry.name),
  );
  if (!files.length) throw new Error(`No files match: ${fileName}`);
  for (const entry of files) {
    const file = path.resolve(directory, entry.name);
    await fs.promises.unlink(file);
    logger.debug(`Deleted: ${file}`);
  }
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
}
return actionParameters.ExecutionResult;
