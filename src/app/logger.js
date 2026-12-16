// Structured JSON logs on stdout, so Promtail can ship them to Loki
// and Grafana can filter them by level, route or status.
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };

function createLogger(level = 'info', out = process.stdout) {
  const min = LEVELS[level] ?? LEVELS.info;
  const write = (lvl, msg, fields = {}) => {
    if (LEVELS[lvl] < min) return;
    out.write(JSON.stringify({ time: new Date().toISOString(), level: lvl, msg, ...fields }) + '\n');
  };
  return {
    debug: (m, f) => write('debug', m, f),
    info: (m, f) => write('info', m, f),
    warn: (m, f) => write('warn', m, f),
    error: (m, f) => write('error', m, f),
  };
}

module.exports = { createLogger };
