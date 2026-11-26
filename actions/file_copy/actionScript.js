const fs = require("node:fs");
const path = require("node:path");
const anymatch = require("anymatch");
const { cleanPath } = require("./utils");

actionParameters.ExecutionResult = SUCCESS;
try {
  if (typeof actionParameters.source !== "string" || !actionParameters.source.trim()) throw new Error("Missing source file");
  if (typeof actionParameters.target !== "string" || !actionParameters.target.trim()) throw new Error("Missing target folder");
  const file = cleanPath(actionParameters.source);
  const folder = cleanPath(actionParameters.target);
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
  // Check every destination before starting a wildcard copy.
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
    await fs.promises.cp(sourceFile, targetFile, { dereference: false, verbatimSymlinks: true, force: true });
    logger.debug(`Copied: ${sourceFile} to ${targetFile}`);
  }
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
}
return actionParameters.ExecutionResult;
