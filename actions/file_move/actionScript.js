const fs = require("node:fs");
const path = require("node:path");
const anymatch = require("anymatch");
const { cleanPath } = require("./utils");

actionParameters.ExecutionResult = SUCCESS;
try {
  if (typeof actionParameters.file !== "string" || !actionParameters.file.trim()) throw new Error("Missing source file");
  if (typeof actionParameters.folder !== "string" || !actionParameters.folder.trim()) throw new Error("Missing target folder");
  const file = cleanPath(actionParameters.file);
  const folder = cleanPath(actionParameters.folder);
  const directory = path.dirname(file);
  const mask = path.basename(file);
  const files = (await fs.promises.readdir(directory, { withFileTypes: true })).filter(
    (entry) => (entry.isFile() || entry.isSymbolicLink()) && anymatch(mask, entry.name),
  );
  if (!files.length) throw new Error(`No files match: ${file}`);
  await fs.promises.mkdir(folder, { recursive: true });
  const sourceDirectory = await fs.promises.realpath(directory);
  const targetDirectory = await fs.promises.realpath(folder);
  if (sourceDirectory === targetDirectory) throw new Error("Source and target folders are the same");

  const moves = [];
  // Check every destination before starting a wildcard move.
  for (const entry of files) {
    const sourceFile = path.join(sourceDirectory, entry.name);
    const targetFile = path.join(targetDirectory, entry.name);
    const sourceStats = await fs.promises.lstat(sourceFile);
    let targetStats;
    try {
      targetStats = await fs.promises.lstat(targetFile);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    if (targetStats && !targetStats.isFile() && !targetStats.isSymbolicLink()) throw new Error(`Target is not a file: ${targetFile}`);
    if (targetStats && sourceStats.dev === targetStats.dev && sourceStats.ino === targetStats.ino)
      throw new Error(`Source and target refer to the same file: ${sourceFile}`);
    moves.push({ sourceFile, targetFile });
  }
  for (const { sourceFile, targetFile } of moves) {
    try {
      await fs.promises.rename(sourceFile, targetFile);
    } catch (error) {
      if (error.code !== "EXDEV") throw error;
      await fs.promises.cp(sourceFile, targetFile, { dereference: false, verbatimSymlinks: true, force: true });
      await fs.promises.unlink(sourceFile);
    }
    logger.debug(`Moved: ${sourceFile} to ${targetFile}`);
  }
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
}
return actionParameters.ExecutionResult;
