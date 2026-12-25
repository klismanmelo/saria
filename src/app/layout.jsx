import "./globals.css";
import { cookies } from "next/headers";
import { ToastProvider } from "#src/components/ui/toast.jsx";
import { TooltipProvider } from "#src/components/ui/tooltip.jsx";
import { THEME_COOKIE } from "#src/lib/preferences.js";
import { t } from "#src/messages/pt-br.js";

export const metadata = {
  title: { default: t.brand, template: `%s | ${t.brand}` },
  description: "Projete, compreenda, documente e simule sistemas.",
};

export default async function RootLayout({ children }) {
  const theme = (await cookies()).get(THEME_COOKIE)?.value === "light" ? "light" : "dark";
  return (
    <html lang="pt-BR" data-theme={theme}>
      <body>
        <TooltipProvider>
          <ToastProvider>{children}</ToastProvider>
        </TooltipProvider>
      </body>
    </html>
  );
}
