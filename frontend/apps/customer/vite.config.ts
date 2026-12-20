import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5175,
    proxy: {
      "/auth": "http://localhost:4000",
      "/me": "http://localhost:4000",
      "/delivery": "http://localhost:4000",
      "/deliveries": "http://localhost:4000",
      "/tracking": "http://localhost:4000",
      "/driver-invites": "http://localhost:4000",
      "/driver-network": "http://localhost:4000",
      "/service-requests": "http://localhost:4000",
      "/oidc": {
        target: "http://localhost:8080/realms/viagem-rastreada-dev/protocol/openid-connect",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/oidc/, ""),
      },
      "/socket.io": {
        target: "http://localhost:4000",
        ws: true,
      },
    },
  },
});
