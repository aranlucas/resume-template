import baseConfig from "./vitest.config.mjs";

const config = {
  ...baseConfig,
  test: {
    ...baseConfig.test,
    globalSetup: ["./test/pdf-preflight.mjs"],
  },
};

export default config;
