import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "DEV_");
  // Vite already permits localhost and literal IP addresses. Explicitly allow
  // Arena preview hosts and any locally configured development hosts only.
  const extraHosts = (env.DEV_ALLOWED_HOSTS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    plugins: [react(), tailwindcss()],
    server: {
      host: "0.0.0.0",
      allowedHosts: [".e2b.app", ...extraHosts],
      proxy: { "/api": "http://127.0.0.1:4000" },
    },
  };
});
