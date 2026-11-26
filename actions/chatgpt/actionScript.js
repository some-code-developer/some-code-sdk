// Documentation
// https://www.npmjs.com/package/openai

const { OpenAI } = require("openai");
actionParameters.ExecutionResult = SUCCESS;
try {
  const openai = new OpenAI({
    apiKey: actionParameters.connection.password,
  });

  const chatCompletion = await openai.chat.completions.create({
    messages: [{ role: "user", content: actionParameters.prompt }],
    model: actionParameters.model,
  });

  const message = chatCompletion.choices?.[0]?.message;
  if (typeof message?.content !== "string") throw new Error(message?.refusal || "No text completion returned");
  actionParameters.Completion = message.content;
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
}
return actionParameters.ExecutionResult;
