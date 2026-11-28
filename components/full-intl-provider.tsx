import { NextIntlClientProvider } from "next-intl";

/**
 * Da a los componentes de cliente TODAS las traducciones. La plantilla raíz
 * (app/layout.tsx) solo pasa las de la portada para que esta pese menos; cada
 * zona de la app (sus layouts) se envuelve con esto. Sin `messages`, el
 * proveedor toma de nuevo las del idioma de la petición (i18n/request.ts).
 */
export function FullIntlProvider({ children }: { children: React.ReactNode }) {
  return <NextIntlClientProvider>{children}</NextIntlClientProvider>;
}
