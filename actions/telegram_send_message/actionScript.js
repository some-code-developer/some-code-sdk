const fetch = require("node-fetch");

actionParameters.ExecutionResult = SUCCESS;

try {
  const apiUrl = `https://api.telegram.org/bot${actionParameters.connection.password}/sendMessage`;
  const messagePayload = {
    chat_id: actionParameters.chatId,
    text: actionParameters.message,
  };

  // Send the message using fetch
  const response = await fetch(apiUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(messagePayload),
  });

  const result = await response.json();
  if (!response.ok || result.ok !== true)
    throw new Error(result.description || `Failed to send message to Telegram: ${response.status} ${response.statusText}`);
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
}

return actionParameters.ExecutionResult;
