import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  build: {
    // The default leaves out iPhones that stop at iOS 15, such as the first SE
    target: ["chrome111", "edge111", "firefox114", "safari15.4"],
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/three")) return "three";
        },
      },
    },
  },
});
