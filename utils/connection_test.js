const path = require("node:path");
const fs = require("fs");
const vm = require("node:vm");
const winston = require("winston");

const { createLogger } = require("winston");
const { screenFormat } = require("./winstonFormats");

const { ERROR, SUCCESS } = require("./consts");

const createWorkflowLogger = (level) => {
  const transportsArray = [
    new winston.transports.Console({
      handleExceptions: false,
      format: screenFormat,
    }),
  ];

  if (process.env.NODE_ENV === "test" && level !== "debug") {
    transportsArray[0].silent = true;
  }

  return createLogger({
    level,
    transports: transportsArray,
    exitOnError: false,
  });
};

const getCode = (code) => `(async function ()  { ${code}  })()`;

function getValidationScript(actionCode) {
  return fs.readFileSync(path.resolve("./connections", actionCode, "validationScript.js"));
}

const executeConnectionValidationScript = async (connectionToTest, connectionParameters, level = "info") => {
  // Init variables and const's

  let executionResult = { status: SUCCESS, message: "Success" };

  // Creating logger
  const logger = createWorkflowLogger(level);

  try {
    logger.debug(`Testing Connection Validation Script: ${connectionToTest}`);

    let connectionTestCode = getValidationScript(connectionToTest);

    // Actual execution
    const context = { require, connectionParameters, ERROR, SUCCESS };
    vm.createContext(context); // Contextify the object.
    executionResult = await vm.runInNewContext(getCode(connectionTestCode), context);
    if (!executionResult || ![SUCCESS, ERROR].includes(executionResult.status)) throw new Error("Validator returned an invalid result");
  } catch (e) {
    const message = typeof e?.message === "string" ? e.message : String(e);
    logger.info(message);
    if (typeof e?.stack === "string") logger.info(e.stack.replace(message, ""));
    executionResult = { status: ERROR, message };
  }

  logger.debug(`Execution Result: ${executionResult.status}`);

  return executionResult.status;
};

module.exports = executeConnectionValidationScript;
