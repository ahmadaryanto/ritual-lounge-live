import "./globals.css";
import type { Metadata } from "next";
import { Providers } from "@/components/providers";

const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://your-live-domain.example";
const title = "Ritual Lounge | On-Chain Room Chat";
const description =
  "A Ritual-native public lounge where human chat and oracle-assisted replies both land on-chain with live streaming responses.";
const socialImage = "https://unavatar.io/x/ritualfnd";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title,
  description,
  applicationName: "Ritual Lounge",
  keywords: [
    "Ritual",
    "on-chain chat",
    "web3 social",
    "AI oracle",
    "streaming chatbot",
    "Ritual Chain"
  ],
  alternates: {
    canonical: "/"
  },
  icons: {
    icon: [{ url: socialImage, type: "image/png" }],
    shortcut: [socialImage],
    apple: [{ url: socialImage }]
  },
  openGraph: {
    title,
    description,
    url: appUrl,
    siteName: "Ritual Lounge",
    type: "website",
    images: [
      {
        url: socialImage,
        width: 400,
        height: 400,
        alt: "Ritual Lounge"
      }
    ]
  },
  twitter: {
    card: "summary",
    title,
    description,
    images: [socialImage],
    creator: "@ritualfnd"
  },
  robots: {
    index: true,
    follow: true
  }
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
