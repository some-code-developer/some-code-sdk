const { Xslt, XmlParser } = require("xslt-processor");

// Very limited functionality
// Better to replace it something else in the future

actionParameters.ExecutionResult = SUCCESS;
try {
  if (typeof actionParameters.xml !== "string" || !actionParameters.xml.trim()) throw new Error("Missing XML");
  if (typeof actionParameters.xslt !== "string" || !actionParameters.xslt.trim()) throw new Error("Missing XSLT");

  const xslt = new Xslt();
  const parser = new XmlParser();
  actionParameters.result = await xslt.xsltProcess(parser.xmlParse(actionParameters.xml), parser.xmlParse(actionParameters.xslt));
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
}
return actionParameters.ExecutionResult;
