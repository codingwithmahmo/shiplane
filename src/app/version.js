// The live CI/CD verification string.
// During the demo, change this to 'v1.0.1 - Live Change Verified', commit and push.
// The pipeline builds, tests, scans and deploys it, and the footer and /health update live.
const APP_VERSION = 'v1.0.1 - Live Change Verified';

module.exports = { APP_VERSION };
