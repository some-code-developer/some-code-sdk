const fetch = require("node-fetch");

const result = { status: SUCCESS, message: "Success" };
try {
  if (typeof connectionParameters.password !== "string" || !connectionParameters.password.trim()) throw new Error("Missing Telegram bot token");
  const response = await fetch(`https://api.telegram.org/bot${connectionParameters.password}/getMe`, { timeout: 10000 });
  const body = await response.json();
  if (!response.ok || body.ok !== true) throw new Error(body.description || `Telegram validation failed: ${response.status}`);
} catch (error) {
  result.status = ERROR;
  result.message = error.message;
}
return result;
