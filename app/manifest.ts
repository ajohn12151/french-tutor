import type { MetadataRoute } from "next";

/**
 * Makes the app installable to the phone home screen.
 *
 * `display: standalone` removes the browser chrome, which matters more than it
 * sounds: the address bar and tab strip eat vertical space on a screen that's
 * mostly one big microphone button.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "French",
    short_name: "French",
    description: "Personal speaking-first French tutor",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0f1115",
    theme_color: "#0f1115",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
