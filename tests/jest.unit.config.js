// Fix the timezone so calendar tests exercise the same daylight saving rules.
process.env.TZ = "Europe/London";

module.exports = {
  rootDir: "..",
  testEnvironment: "node",
  testMatch: ["<rootDir>/tests/**/*.unit.test.js"],
  collectCoverage: false,
};
