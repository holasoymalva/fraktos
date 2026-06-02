console.log("Starting admin frontend...");
console.log("CWD:", process.cwd());

let ticks = 0;
const interval = setInterval(() => {
  ticks++;
  console.log(`[Admin Tick ${ticks}] Rendering admin panel...`);
  if (ticks >= 60) {
    clearInterval(interval);
  }
}, 1000);

process.on('SIGTERM', () => {
  console.log("SIGTERM received, shutting down admin frontend...");
  clearInterval(interval);
  process.exit(0);
});
