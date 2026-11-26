const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { EventEmitter } = require("node:events");
const { Response } = require("node-fetch");
const { SUCCESS, ERROR } = require("../../utils/consts");
const names = [
  "ChatGPT",
  "Database",
  "FTP",
  "GoogleIndexingAPI",
  "HL7",
  "IMAP4",
  "KAFKA",
  "MQTT",
  "Office365",
  "RabbitMQ",
  "Redis",
  "SMTP",
  "Telegram",
];
async function execute(name, parameters, modules = {}) {
  const source = fs.readFileSync(path.resolve(__dirname, "../../connections", name, "validationScript.js"), "utf8");
  const properties = require(`../../connections/${name}/properties.json`);
  const declared = new Set(properties.map((property) => property.name));
  for (const [, key] of source.matchAll(/connectionParameters\.(\w+)/g)) expect(declared.has(key)).toBe(true);
  return vm.runInNewContext(`(async () => { "use strict"; ${source} })()`, {
    require: (id) => (Object.prototype.hasOwnProperty.call(modules, id) ? modules[id] : require(id)),
    connectionParameters: parameters,
    SUCCESS,
    ERROR,
  });
}
function fixture(name, options = {}) {
  const parameters = {
    host: "example.test",
    port: 1234,
    user: "user",
    username: "username",
    password: "secret",
    protocol: "mqtt://",
    type: "mysql",
    database: "db",
    usetls: "false",
    secure: "true",
    enableSSL: "true",
    email: "service@example.test",
    clientId: "client-id",
    tenantID: "tenant-id",
    clientSecret: "client-secret",
  };
  const client = new EventEmitter();
  const captured = {};
  const failure = () => {
    if (options.failed) throw new Error("Authentication failed");
  };
  const modules = {};
  if (name === "ChatGPT")
    modules.openai = {
      OpenAI: function (config) {
        captured.config = config;
        this.models = {
          list: jest.fn(async () => {
            failure();
          }),
        };
      },
    };
  if (name === "GoogleIndexingAPI")
    modules.googleapis = {
      google: {
        auth: {
          JWT: function (config) {
            captured.config = config;
            this.authorize = jest.fn(async () => {
              failure();
            });
          },
        },
      },
    };
  if (name === "Database") {
    client.isInitialized = false;
    client.initialize = jest.fn(async () => {
      failure();
      client.isInitialized = true;
    });
    client.destroy = jest.fn(async () => {
      client.isInitialized = false;
    });
    modules.typeorm = {
      DataSource: function (config) {
        captured.config = config;
        return client;
      },
    };
  }
  if (name === "FTP") {
    client.access = jest.fn(async (config) => {
      captured.config = config;
      failure();
    });
    client.close = jest.fn();
    modules["basic-ftp"] = {
      Client: function () {
        return client;
      },
    };
  }
  if (name === "SMTP") {
    client.verify = jest.fn(async () => {
      failure();
    });
    client.close = jest.fn();
    modules.nodemailer = {
      createTransport: (config) => {
        captured.config = config;
        return client;
      },
    };
  }
  if (name === "Redis") {
    client.isOpen = false;
    client.connect = jest.fn(async () => {
      failure();
      client.isOpen = true;
    });
    client.ping = jest.fn(async () => {
      if (options.pingFailed) {
        client.emit("error", new Error("Ping failed"));
        throw new Error("Ping failed");
      }
      return "PONG";
    });
    client.get = jest.fn();
    client.close = jest.fn(async () => {
      client.isOpen = false;
    });
    client.destroy = jest.fn(() => {
      client.isOpen = false;
    });
    modules.redis = {
      createClient: (config) => {
        captured.config = config;
        return client;
      },
    };
  }
  if (name === "KAFKA") {
    client.connect = jest.fn(async () => {
      failure();
    });
    client.disconnect = jest.fn(async () => {});
    modules.kafkajs = {
      logLevel: {
        NOTHING: 0,
      },
      Kafka: function (config) {
        captured.config = config;
        this.admin = () => client;
      },
    };
  }
  if (name === "IMAP4") {
    client.connect = jest.fn(() => {
      setImmediate(() => client.emit(options.closed ? "close" : options.failed ? "error" : "ready", new Error("Authentication failed")));
    });
    client.end = jest.fn();
    modules["node-imap"] = function (config) {
      captured.config = config;
      return client;
    };
  }
  if (name === "MQTT") {
    client.endAsync = jest.fn(async () => {});
    client.publish = jest.fn();
    modules.mqtt = {
      connect: (url, config) => {
        captured.url = url;
        captured.config = config;
        setImmediate(() => client.emit(options.closed ? "close" : options.failed ? "error" : "connect", new Error("Authentication failed")));
        return client;
      },
    };
  }
  if (name === "RabbitMQ") {
    client.disconnect = jest.fn();
    client.socket = {
      destroy: jest.fn(),
    };
    client.exchange = jest.fn();
    modules.amqp = {
      createConnection: (config, implementation) => {
        captured.config = config;
        captured.implementation = implementation;
        setImmediate(() => client.emit(options.closed ? "close" : options.failed ? "error" : "ready", new Error("Authentication failed")));
        return client;
      },
    };
  }
  if (name === "HL7") {
    client.listening = false;
    client.listen = jest.fn((config) => {
      captured.config = config;
      setImmediate(() => {
        if (options.failed) client.emit("error", new Error("Port in use"));
        else {
          client.listening = true;
          client.emit("listening");
        }
      });
    });
    client.close = jest.fn((callback) => {
      client.listening = false;
      callback();
    });
    modules["node:net"] = {
      createServer: () => client,
    };
  }
  if (["Telegram", "Office365"].includes(name)) {
    modules["node-fetch"] = jest.fn(async (url, request) => {
      captured.url = url;
      captured.request = request;
      return new Response(
        JSON.stringify(
          options.failed
            ? {
                ok: false,
                description: "Invalid token",
                error_description: "Authentication failed",
              }
            : name === "Telegram"
              ? {
                  ok: true,
                  result: {
                    id: 123,
                    is_bot: true,
                  },
                }
              : {
                  access_token: "token",
                },
        ),
        {
          status: options.failed ? 401 : 200,
        },
      );
    });
  }
  return {
    parameters,
    modules,
    client,
    captured,
  };
}

module.exports = {
  fs,
  path,
  vm,
  EventEmitter,
  Response,
  SUCCESS,
  ERROR,
  names,
  execute,
  fixture,
};
