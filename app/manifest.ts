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
    name: "Speaking tutor",
    short_name: "Tutor",
    description: "Speaking-first AI language tutor",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#161b33",
    theme_color: "#161b33",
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
