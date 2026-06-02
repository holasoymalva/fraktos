console.log("Starting client frontend...");
console.log("CWD:", process.cwd());

let ticks = 0;
const interval = setInterval(() => {
  ticks++;
  console.log(`[Client Tick ${ticks}] Serving user interface...`);
  if (ticks >= 60) {
    clearInterval(interval);
  }
}, 1000);

process.on('SIGTERM', () => {
  console.log("SIGTERM received, shutting down client frontend...");
  clearInterval(interval);
  process.exit(0);
});
