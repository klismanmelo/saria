import Image from "next/image";
import Link from "next/link";
import { FlowDemo } from "./flow-demo.jsx";
import { Views } from "./views.jsx";
import cited from "../images/trecho-citado.webp";
import proposal from "../images/proposta.webp";
import { Button } from "#src/components/ui/button.jsx";
import { Wordmark } from "#src/components/ui/wordmark.jsx";
import { t } from "#src/messages/pt-br.js";

const text = t.landing;
const WIDTH = "mx-auto w-full max-w-7xl px-5 sm:px-8";
const TITLE = "text-[clamp(1.75rem,3.2vw,2.5rem)] leading-[1.12] [font-stretch:120%]";
const LEAD = "text-lg text-ink-soft max-w-[58ch] text-pretty";

/** Apresentação pública da SArIA. @param {{ signedIn: boolean }} props */
export function LandingPage({ signedIn }) {
  const start = signedIn ? { href: "/projetos", label: text.openProjects } : { href: "/entrar", label: text.start };
  return (
    <>
      <header className={`${WIDTH} flex items-center justify-between gap-4 py-4`}>
        <Wordmark />
        <Button asChild variant="secondary"><Link href={start.href}>{signedIn ? text.openProjects : t.account.signIn}</Link></Button>
      </header>

      <main>
        <div className={`${WIDTH} pt-8 pb-20 sm:pt-12 lg:pb-28`}>
          <div className="mb-10 grid gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-end">
            <h1 className="max-w-[15ch] text-[clamp(2.25rem,5.6vw,4.5rem)] leading-[1.02] font-bold tracking-[-0.02em] [font-stretch:125%]">{text.title}</h1>
            <div className="grid justify-items-start gap-5">
              <p className="text-lg text-pretty text-ink-soft">{text.body}</p>
              <Button asChild className="h-12 px-6 text-base"><Link href={start.href}>{start.label}</Link></Button>
            </div>
          </div>
          <FlowDemo />
        </div>

        <section className="border-y border-line bg-panel py-20 lg:py-28">
          <div className={WIDTH}>
            <h2 className={TITLE}>{text.views.title}</h2>
            <p className={`${LEAD} mt-4`}>{text.views.body}</p>
            <Views />
          </div>
        </section>

        <section className={`${WIDTH} grid items-center gap-10 py-20 lg:grid-cols-[22rem_minmax(0,1fr)] lg:gap-16 lg:py-28`}>
          <div>
            <h2 className={TITLE}>{text.proposal.title}</h2>
            <p className={`${LEAD} mt-5`}>{text.proposal.body}</p>
            <p className={`${LEAD} mt-4`}>{text.proposal.claude}</p>
          </div>
          <Image src={proposal} alt={text.proposal.image} sizes="(min-width: 1024px) 820px, 200vw" className="max-sm:aspect-[9/16] max-sm:object-cover max-sm:object-right rounded-panel border border-line" />
        </section>

        <section className={`${WIDTH} grid items-center gap-10 pb-20 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-16 lg:pb-28`}>
          <div className="lg:order-2">
            <h2 className={TITLE}>{text.documents.title}</h2>
            <p className={`${LEAD} mt-5`}>{text.documents.body}</p>
          </div>
          <Image src={cited} alt={text.documents.image} sizes="(min-width: 1024px) 750px, 200vw" className="max-sm:aspect-square max-sm:object-cover max-sm:object-left-bottom rounded-panel border border-line" />
        </section>

        <section className={`${WIDTH} pb-20 lg:pb-28`}>
          <h2 className={TITLE}>{text.details.title}</h2>
          <dl className="mt-8 border-t border-line">
            {text.details.items.map(({ name, body }) => (
              <div key={name} className="grid gap-x-10 gap-y-1 border-b border-line py-5 sm:grid-cols-[16rem_minmax(0,1fr)]">
                <dt className="text-heading font-semibold">{name}</dt>
                <dd className="max-w-[62ch] text-base text-ink-soft">{body}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="sheet border-t border-line py-20 lg:py-28">
          <div className={`${WIDTH} grid justify-items-start gap-8`}>
            <h2 className="max-w-[18ch] text-[clamp(2rem,4.4vw,3.5rem)] leading-[1.05] font-bold tracking-[-0.02em] [font-stretch:125%]">{text.closing}</h2>
            <Button asChild className="h-12 px-6 text-base"><Link href={start.href}>{start.label}</Link></Button>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className={`${WIDTH} flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-6`}>
          <Wordmark />
          <p className="text-ink-soft">{t.brandLong}</p>
        </div>
      </footer>
    </>
  );
}
