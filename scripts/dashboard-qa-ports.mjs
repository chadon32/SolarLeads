// Only fixed loopback slots are supported; never accept an external test target.
const alternate = process.env.DASHBOARD_QA_SLOT === "alternate";
export const qaAppPort = alternate ? 3184 : 3183;
export const qaFixturePort = alternate ? 3284 : 3283;
