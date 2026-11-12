import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import { AppProviders } from "@/components/providers";
import { setTextLocale } from "@/i18n/text";
import { Toaster } from "@/components/ui/sonner";
import { tr } from "@/i18n/text";
import "./globals.css";

const sans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-ibm-plex-sans",
  display: "swap",
});

const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-ibm-plex-mono",
  display: "swap",
});

// Cada página se arma en el momento, nunca al compilar: el idioma (y lo que se ve) sale de las preferencias de la
// persona, que cambian sin volver a compilar
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: tr("opensoma"),
  description: tr("Gestioná packs de skills y rules para opensoma"),
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // El idioma de la interfaz (next-intl, sin idioma en la dirección: ver src/i18n/request.ts)
  const locale = await getLocale();
  // Los textos con tr() (src/i18n/text.ts) que arma el servidor en este pedido
  setTextLocale(locale);
  const themeBoot = `(function(){try{var t=localStorage.getItem("skillforge-theme");if(t==="dark"||(!t&&window.matchMedia("(prefers-color-scheme: dark)").matches)){document.documentElement.classList.add("dark");}var d=localStorage.getItem("skillforge-density");document.documentElement.setAttribute("data-density",d==="comfortable"?"comfortable":"compact");}catch(e){}})();`;

  return (
    <html
      lang={locale}
      suppressHydrationWarning
      className={`${sans.variable} ${mono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBoot }} />
      </head>
      <body className="h-full overflow-hidden bg-canvas font-sans text-ink">
        <NextIntlClientProvider>
          <AppProviders>
            {children}
            <Toaster />
          </AppProviders>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
