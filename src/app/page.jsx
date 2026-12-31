import { LandingPage } from "#src/features/landing/components/landing-page.jsx";
import { currentActor } from "#src/lib/session.js";
import { t } from "#src/messages/pt-br.js";

const { pageTitle, description } = t.landing;

export const metadata = {
  title: { absolute: pageTitle },
  description,
  openGraph: { title: pageTitle, description, locale: "pt_BR", type: "website", siteName: t.brand },
};

export default async function Home() {
  return <LandingPage signedIn={Boolean(await currentActor())} />;
}
