import type { Metadata, Viewport } from "next";
import "./globals.css";
import Boot from "./Boot";

export const metadata: Metadata = {
  title: "French",
  description: "Speaking-first AI French tutor. Bring your own Claude API key.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "French",
    statusBarStyle: "black-translucent",
  },
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#0f1115",
  // The mic button sits at the bottom of the screen; without this it ends up
  // under the home indicator on iOS.
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="shell">
          <Boot>{children}</Boot>
        </div>
      </body>
    </html>
  );
}
