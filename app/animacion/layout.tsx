import { FullIntlProvider } from "@/components/full-intl-provider";

// Traducciones completas para esta zona (la raíz solo pasa las de la portada).
export default function Layout({ children }: { children: React.ReactNode }) {
  return <FullIntlProvider>{children}</FullIntlProvider>;
}
