import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "HarbourScope — Coastal Port Weather Intelligence",
  description:
    "Historical marine environmental research across Sri Lankan coastal sampling locations.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
