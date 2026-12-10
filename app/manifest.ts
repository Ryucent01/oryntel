import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Oryntel",
    short_name: "Oryntel",
    start_url: "/stay/demo-hotel",
    scope: "/",
    display: "standalone",
    background_color: "#f4f8f6",
    theme_color: "#185d50",
    icons: [
      { src: "/icons/oryntel-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/oryntel-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
