import type { Metadata } from "next";
import { Cal_Sans, Geist_Mono, Inter } from "next/font/google";
import { SupabaseConfigProvider } from "@/components/supabase-config-provider";
import { getSupabasePublicConfig } from "@/lib/supabase/public-config";
import "./globals.css";

// Inter for text, Cal Sans for headings (h1, h2), Geist Mono for codes.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const calSans = Cal_Sans({
  variable: "--font-cal-sans",
  weight: "400",
  subsets: ["latin"],
  // next/font has no size data for Cal Sans to tune a fallback font with.
  adjustFontFallback: false,
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Viewing Scheduler",
  description: "Book and manage property viewings across letting agencies.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Read per request on the server and passed down to the browser (see public-config.ts).
  const supabaseConfig = await getSupabasePublicConfig();

  return (
    <html
      lang="en-GB"
      className={`${inter.variable} ${calSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <SupabaseConfigProvider config={supabaseConfig}>{children}</SupabaseConfigProvider>
      </body>
    </html>
  );
}
