console.log("Starting backend server...");
console.log("PORT:", process.env.PORT || "not set");
console.log("DEBUG:", process.env.DEBUG || "not set");
console.log("SECRET_KEY:", process.env.SECRET_KEY || "not set");

let ticks = 0;
const interval = setInterval(() => {
  ticks++;
  console.log(`[Server Tick ${ticks}] Service is healthy.`);
  if (ticks >= 60) {
    clearInterval(interval);
  }
}, 1000);

process.on('SIGTERM', () => {
  console.log("SIGTERM received, shutting down server...");
  clearInterval(interval);
  process.exit(0);
});
