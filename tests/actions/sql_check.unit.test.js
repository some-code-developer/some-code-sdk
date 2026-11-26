describe("sql_check", () => {
  const suiteFixture = require("../helpers/sql_core_fixtures");
  const { path, Database, run } = suiteFixture;

  test.each(["sql_check"])("%s works with the installed SQLite driver", async (action) => {
    const database = path.join(suiteFixture.directory, "database.db");
    const db = new Database(database);
    db.exec("CREATE TABLE example (value INTEGER); INSERT INTO example VALUES (5)");
    db.close();
    const sql = action === "sql_script" ? "INSERT INTO example VALUES (6)" : "SELECT count(*) AS count FROM example";
    const { result, parameters } = await run(action, {
      connection: {
        type: "sqlite",
        database,
      },
      sql,
    });
    expect(result).toBe("SUCCESS");
    if (action === "sql_data")
      expect(parameters.data).toEqual([
        {
          count: 1,
        },
      ]);
    if (action === "sql_count") expect(parameters.count).toBe(1);
    if (action === "sql_script") {
      const verify = new Database(database);
      try {
        expect(verify.prepare("SELECT count(*) AS n FROM example").get().n).toBe(2);
      } finally {
        verify.close();
      }
    }
  });
  test.each(["sql_check"])("%s cleans up after query failures and normalizes replacement flags", async (action) => {
    for (const replaceVariables of [false, "false", true, "true"]) {
      const ds = {
        isInitialized: true,
        initialize: async () => {},
        query: jest.fn(async () => {
          throw new Error("Query failed");
        }),
        destroy: jest.fn(async () => {}),
      };
      const { result } = await run(
        action,
        {
          connection: {
            type: "mysql",
          },
          sql: "SELECT #value#",
          replaceVariables,
        },
        {
          modules: {
            typeorm: {
              DataSource: function () {
                return ds;
              },
            },
          },
          variables: {
            "#value#": 0,
          },
        },
      );
      expect(result).toBe("ERROR");
      expect(ds.destroy).toHaveBeenCalledTimes(1);
      expect(ds.query).toHaveBeenCalledWith([true, "true"].includes(replaceVariables) ? "SELECT 0" : "SELECT #value#");
    }
  });
  test.each(["sql_check"])("%s handles empty results", async (action) => {
    const ds = {
      isInitialized: true,
      initialize: async () => {},
      query: async () => [],
      destroy: jest.fn(async () => {}),
    };
    const { result, parameters } = await run(
      action,
      {
        connection: {
          type: "mysql",
        },
        sql: "SELECT value",
      },
      {
        modules: {
          typeorm: {
            DataSource: function () {
              return ds;
            },
          },
        },
      },
    );
    expect(result).toBe(action === "sql_count" ? "SUCCESS" : "ERROR");
    if (action === "sql_count") expect(parameters.count).toBe(0);
    expect(ds.destroy).toHaveBeenCalledTimes(1);
  });
});
