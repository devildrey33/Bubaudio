import Application from "./Application.js";

window.addEventListener("error", (e) => {
    console.error("STACK:", e.error?.stack ?? e.message);
});
window.addEventListener("unhandledrejection", (e) => {
    console.error("REJECTION:", e.reason?.stack ?? String(e.reason));
});

const app = new Application();
await app.initialize();
window.app = app;
