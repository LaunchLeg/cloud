import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
	root: "web",
	plugins: [react(), tailwindcss()],
	build: {
		outDir: "../dist",
		emptyOutDir: true,
		// The page's CSP takes no inline files but images
		assetsInlineLimit: 0,
		modulePreload: { polyfill: false },
	},
	server: {
		port: 5174,
		strictPort: true,
		proxy: { "/api": "http://localhost:8790" },
	},
});
