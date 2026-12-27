import type { Metadata, Viewport } from "next";
import "./globals.css";
import Boot from "./Boot";
import Aurora from "./Aurora";
import { Baloo_2, Literata } from "next/font/google";

// Literata for what is said (latin-ext covers French, Spanish and pinyin tone marks);
// Baloo 2 for the game around it (it also has Devanagari, for Hindi later).
const serif = Literata({ subsets: ["latin", "latin-ext"], variable: "--font-serif", display: "swap" });
const ui = Baloo_2({
  subsets: ["latin", "latin-ext", "devanagari"],
  weight: ["400", "600", "700", "800"],
  variable: "--font-ui",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Speaking tutor",
  description: "Speaking-first AI language tutor (French, Spanish). Bring your own Claude API key.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Speaking tutor",
    statusBarStyle: "black-translucent",
  },
  icons: { icon: "/icon.svg", apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#0b0820",
  // The mic button sits at the bottom of the screen; without this it ends up
  // under the home indicator on iOS.
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${serif.variable} ${ui.variable}`}>
      <body>
        <Aurora />
        <div className="shell">
          <Boot>{children}</Boot>
        </div>
      </body>
    </html>
  );
}
