const dayjs = require("dayjs");
const { setTimeout } = require("timers/promises");
actionParameters.ExecutionResult = SUCCESS;
try {
  const startDateTime = new Date(actionParameters.startDateTime);
  if (!Number.isFinite(startDateTime.getTime())) throw new Error("Invalid start date time");
  const wait = [true, "true", 1, "1"].includes(actionParameters.wait);
  if (new Date() < startDateTime && !wait) throw new Error(`Start Date Time is in the future: ${dayjs(startDateTime).toISOString()}`);
  while (new Date() < startDateTime) {
    if (typeof isPaused === "function" ? isPaused() : isPaused) throw new Error("Execution aborted");
    await setTimeout(Math.min(1000, startDateTime.getTime() - Date.now()));
  }
  logger.info(`Current time: ${dayjs().toISOString()}`);
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
}
return actionParameters.ExecutionResult;
