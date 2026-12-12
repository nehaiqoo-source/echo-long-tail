import type { Metadata } from "next";
import "@fontsource-variable/sora";
import "@fontsource/ibm-plex-mono/400.css";
import "./globals.css";
export const metadata: Metadata = {
  title: "Echo | A record of what you said",
  description:
    "Wallet-signed predictions, public evidence, and a track record you can check. Built on Solana.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
