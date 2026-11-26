const run = require("../helpers/run_action");
test("run_once validates dates, waits only when needed, and honors cancellation", async () => {
  let clock = new Date("2026-01-01T09:00:00").getTime();
  class Clock extends Date {
    constructor(...args) {
      super(...(args.length ? args : [clock]));
    }
    static now() {
      return clock;
    }
  }
  const sleep = jest.fn(async (milliseconds) => {
    clock += milliseconds;
  });
  const options = {
    context: {
      Date: Clock,
    },
    modules: {
      "timers/promises": {
        setTimeout: sleep,
      },
    },
  };
  expect(
    (
      await run(
        "run_once",
        {
          startDateTime: "invalid",
          wait: false,
        },
        options,
      )
    ).result,
  ).toBe("ERROR");
  expect(
    (
      await run(
        "run_once",
        {
          startDateTime: "2026-01-01T08:59:00",
          wait: false,
        },
        options,
      )
    ).result,
  ).toBe("SUCCESS");
  expect(sleep).not.toHaveBeenCalled();
  expect(
    (
      await run(
        "run_once",
        {
          startDateTime: "2026-01-01T09:00:01",
          wait: true,
        },
        options,
      )
    ).result,
  ).toBe("SUCCESS");
  expect(sleep).toHaveBeenCalledTimes(1);
  expect(
    (
      await run(
        "run_once",
        {
          startDateTime: "2026-01-01T09:00:02",
          wait: true,
        },
        {
          ...options,
          context: {
            Date: Clock,
            isPaused: true,
          },
        },
      )
    ).result,
  ).toBe("ERROR");
});
