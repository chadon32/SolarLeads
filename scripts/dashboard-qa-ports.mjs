// Only fixed loopback slots are supported; never accept an external test target.
const slot = process.env.DASHBOARD_QA_SLOT;
const offset = slot === "isolated" ? 2 : slot === "alternate" ? 1 : 0;
export const qaAppPort = 3183 + offset;
export const qaFixturePort = 3283 + offset;
