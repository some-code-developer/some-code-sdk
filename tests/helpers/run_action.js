const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

module.exports = async function runAction(action, parameters, options = {}) {
  const source = fs.readFileSync(path.resolve(__dirname, "../../actions", action, "actionScript.js"), "utf8");
  const declared = new Set(require(`../../actions/${action}/properties.json`).map((property) => property.name));
  for (const [, name] of source.matchAll(/actionParameters\.(\w+)/g)) {
    if (!declared.has(name)) throw new Error(`Undeclared property ${action}.${name}`);
  }
  const context = {
    require(id) {
      if (Object.prototype.hasOwnProperty.call(options.modules || {}, id)) return options.modules[id];
      if (id === "./utils") return require("../../utils/utils");
      return require(id);
    },
    actionParameters: parameters,
    workflowVariables: options.variables || {},
    workflowParameters: options.globals || {},
    stepExecutionInfo: {},
    SUCCESS: "SUCCESS",
    ERROR: "ERROR",
    isPaused: false,
    logger: { error() {}, info() {}, debug() {} },
    ...options.context,
  };
  const result = await vm.runInNewContext(`(async () => { "use strict"; ${source} })()`, context);
  return { result, parameters, context };
};
