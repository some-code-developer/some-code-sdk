const { EventEmitter } = require("node:events");
const { Response } = require("node-fetch");
const run = require("../helpers/run_action");
async function imap(action, scenario = {}, parameters = {}) {
  let client;
  class Imap extends EventEmitter {
    constructor(config) {
      super();
      this.config = config;
      this.operations = [];
      client = this;
      this.end = jest.fn();
    }
    connect() {
      setImmediate(() => this.emit(scenario.disconnected ? "close" : "ready"));
    }
    getBoxes(callback) {
      callback(scenario.error ? new Error("Boxes failed") : null, {
        Parent: {
          attribs: [],
          delimiter: "/",
          children: {
            Child: {
              attribs: [],
            },
          },
        },
        Hidden: {
          attribs: ["\\Noselect"],
          delimiter: "/",
          children: {
            Nested: {
              attribs: [],
            },
          },
        },
      });
    }
    openBox(box, readOnly, callback) {
      callback(scenario.error ? new Error("Open failed") : null);
    }
    addFlags(uid, flags, callback) {
      this.operations.push({
        uid,
        flags,
      });
      callback();
    }
    serverSupports(capability) {
      return capability === "UIDPLUS" && scenario.uidplus;
    }
    expunge(uid, callback) {
      this.operations.push({
        expunge: uid,
      });
      callback();
    }
    move(uid, box, callback) {
      this.operations.push({
        uid,
        box,
      });
      callback();
    }
    closeBox(expunge, callback) {
      expect(expunge).toBe(false);
      callback();
    }
  }
  const result = await run(
    action,
    {
      connection: {
        usetls: "false",
      },
      box: "INBOX",
      action: "MAR",
      uid: 42,
      ...parameters,
    },
    {
      modules: {
        "node-imap": Imap,
      },
    },
  );
  return {
    ...result,
    client,
  };
}
function deferred() {
  let resolve;
  const promise = new Promise((complete) => {
    resolve = complete;
  });
  return {
    promise,
    resolve,
  };
}

module.exports = {
  EventEmitter,
  Response,
  run,
  imap,
  deferred,
};
