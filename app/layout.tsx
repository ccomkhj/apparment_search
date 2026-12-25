import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = { title: "Apartment search", description: "Finds flats that fit, writes to each landlord once." };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="top">
          <nav>
            <Link href="/" className="brand">Apartment search</Link>
            <Link href="/">Today</Link>
            <Link href="/flats">Flats</Link>
            <Link href="/search">Search</Link>
            <Link href="/message">Message</Link>
            <Link href="/chat">Agent</Link>
          </nav>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
