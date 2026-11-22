import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Peshawar Snooker Lounge",
    short_name: "PSL",
    description: "Snooker club tables, billing, pending & qarza — works offline",
    start_url: "/",
    display: "standalone",
    background_color: "#0a1f12",
    theme_color: "#0f3d24",
    icons: [
      {
        src: "/icon.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/apple-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  };
}
