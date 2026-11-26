const path = require("node:path");
const fs = require("node:fs");
const { cleanPath } = require("./utils");

// Resolve existing ancestors too, so aliases cannot bypass the overlap check.
async function resolveTarget(target) {
  let current = target;
  const missing = [];
  while (true) {
    try {
      return path.join(await fs.promises.realpath(current), ...missing.reverse());
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      const parent = path.dirname(current);
      if (parent === current) throw error;
      missing.push(path.basename(current));
      current = parent;
    }
  }
}

function contains(parent, child) {
  const relative = path.relative(parent, child);
  return relative === "" || (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

actionParameters.ExecutionResult = SUCCESS;
try {
  if (typeof actionParameters.source !== "string" || !actionParameters.source.trim()) throw new Error("Missing source folder");
  if (typeof actionParameters.target !== "string" || !actionParameters.target.trim()) throw new Error("Missing target folder");
  const sourcePath = path.resolve(cleanPath(actionParameters.source));
  const targetPath = path.resolve(cleanPath(actionParameters.target));
  if (!(await fs.promises.lstat(sourcePath)).isDirectory()) throw new Error("Source must be a directory");
  try {
    if (!(await fs.promises.lstat(targetPath)).isDirectory()) throw new Error("Target must be a directory");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const source = await fs.promises.realpath(sourcePath);
  const target = await resolveTarget(targetPath);
  if (contains(source, target) || contains(target, source)) throw new Error("Source and target folders must not overlap");

  // Merge existing directories and preserve symbolic links without following them.
  await fs.promises.cp(source, target, { recursive: true, dereference: false, verbatimSymlinks: true, force: true });
  await fs.promises.rm(source, { recursive: true });
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
}
return actionParameters.ExecutionResult;
