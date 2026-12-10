import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { SupabaseConfigProvider } from "@/components/supabase-config-provider";
import { getSupabasePublicConfig } from "@/lib/supabase/public-config";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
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
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <SupabaseConfigProvider config={supabaseConfig}>{children}</SupabaseConfigProvider>
      </body>
    </html>
  );
}
