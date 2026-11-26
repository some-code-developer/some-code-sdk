const fetch = require("node-fetch");

actionParameters.ExecutionResult = SUCCESS;
try {
  let url = actionParameters.url;
  const response = await fetch(url, { method: "HEAD" });
  actionParameters.responseStatus = response.status;
  actionParameters.responseStatusText = response.statusText;
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`.trim());
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
}
return actionParameters.ExecutionResult;
