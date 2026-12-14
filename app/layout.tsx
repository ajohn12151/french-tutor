import type { Metadata, Viewport } from "next";
import "./globals.css";
import Boot from "./Boot";
import { Atkinson_Hyperlegible, Literata } from "next/font/google";

// Literata for what is said (latin-ext covers French, Spanish and pinyin tone marks);
// Atkinson Hyperlegible for the interface around it.
const serif = Literata({ subsets: ["latin", "latin-ext"], variable: "--font-serif", display: "swap" });
const ui = Atkinson_Hyperlegible({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "700"],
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
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#161b33",
  // The mic button sits at the bottom of the screen; without this it ends up
  // under the home indicator on iOS.
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${serif.variable} ${ui.variable}`}>
      <body>
        <div className="shell">
          <Boot>{children}</Boot>
        </div>
      </body>
    </html>
  );
}
