import type { ReactNode } from "react";
import { useSite } from "../api";
import { Words } from "../motion";
import { Eyebrow, Go } from "../ui";

/** Kept in step with docs/LEGAL_REVIEW.md. The facts match what the software does; a lawyer has not reviewed the wording yet. */
const UPDATED = "1 January 2027";
interface Part { id: string; title: string; body: ReactNode }

function Sheet({ title, intro, parts }: { title: string; intro: string; parts: Part[] }) {
  return (
    <article className="wrap grid gap-12 pb-28 pt-36 sm:pt-44 lg:grid-cols-[17rem_1fr] lg:gap-20">
      <header className="lg:col-start-2"><Eyebrow>Legal</Eyebrow><Words as="h1" text={title} className="h-hero mt-3" /><p className="mt-5 max-w-[60ch] text-lg leading-relaxed text-muted">{intro}</p><p className="mt-4 text-sm text-muted">Last updated {UPDATED}. This version applies while DineFlow is in its pilot stage and will be updated after legal review, before the public launch.</p></header>
      <nav aria-label="Sections" className="lg:sticky lg:top-32 lg:col-start-1 lg:row-start-2 lg:self-start"><ul className="grid gap-1 border-l border-beige">{parts.map((p) => <li key={p.id}><a href={`#${p.id}`} className="-ml-px flex min-h-10 items-center border-l-2 border-transparent pl-4 text-muted transition-colors hover:border-ember hover:text-ink">{p.title}</a></li>)}</ul></nav>
      <div className="grid max-w-[68ch] gap-12 text-[1.05rem] leading-relaxed lg:col-start-2 lg:row-start-2">{parts.map((p) => <section key={p.id} id={p.id}><h2 className="mb-4 text-2xl font-bold tracking-tight">{p.title}</h2><div className="grid gap-4 [&_li]:mb-2 [&_ul]:list-disc [&_ul]:pl-5">{p.body}</div></section>)}</div>
    </article>
  );
}
const Write = () => <Go to="/contact#contact" className="font-semibold text-deep underline underline-offset-4">contact page</Go>;
function Reach() {
  const { site } = useSite();
  const mail = site?.contact.email;
  return <>{mail && <><a href={`mailto:${mail}`} className="font-semibold text-deep underline underline-offset-4">{mail}</a> or the </>}{!mail && "the "}<Write /></>;
}

export function Privacy() {
  return <Sheet title="Privacy Policy" intro="What DineFlow collects, why, who sees it and how long it stays. It covers this website, guests who order through DineFlow, and restaurants that use it." parts={[
    { id: "website", title: "Visitors to this website", body: <><p>When you send a contact message or a demo request, we store what you enter: your name, email, phone number, restaurant details and message. We use it to answer you and to arrange the demo, and only DineFlow staff can see it.</p><p>This website sets no advertising or tracking cookies. The product demonstrations run in your browser and send nothing.</p></> },
    { id: "guests", title: "Guests who order", body: <><p>When you order at a table we collect the name and mobile number you give, your orders, notes, service requests and reviews, and what you write to the AI dining assistant. If the restaurant uses one-time codes, your number is also used to send and check the code.</p><p>Your email address is collected only if you give it: to send one receipt, in which case it is not kept, or to send you coupons and messages from the restaurant if you agree to them.</p><p>The menu keeps your language, basket and table session in your browser so the page works.</p></> },
    { id: "restaurants", title: "Restaurants and their staff", body: <p>We keep the account details of owners and staff, the restaurant's menu, tables, settings, orders and payments, subscription and invoice records, support tickets, and a log of important actions. Passwords and PINs are stored only in a protected form that cannot be read back.</p> },
    { id: "use", title: "Why we use it", body: <p>To take orders to the kitchen, prepare bills, record payments, answer requests, run subscriptions, keep the service secure and prevent misuse. We do not sell personal data.</p> },
    { id: "sharing", title: "Who receives it", body: <><ul><li>The restaurant you ordered from. Each restaurant sees only its own guests and orders.</li><li>Providers that deliver text messages and email, and the payment company when you choose to pay online.</li><li>The AI provider, if the restaurant has the assistant switched on: it receives the text of your messages and the menu details needed to answer. Please do not write private information in the chat.</li></ul></> },
    { id: "keeping", title: "How long we keep it", body: <p>Conversations with the AI assistant are deleted after 30 days. Order, bill and payment records are kept for as long as the restaurant needs them for its accounts and the law requires. Website messages are kept while we are dealing with them and for our records of the conversation.</p> },
    { id: "choices", title: "Your choices", body: <><p>You can stop a restaurant's coupon and follow-up emails with the link inside any of them.</p><p>To see, correct or delete your personal data, write to us through <Reach />. For an order, please name the restaurant and the date so that we can find it.</p></> },
  ]} />;
}

export function Terms() {
  return <Sheet title="Terms of Service" intro="The rules for using this website and DineFlow, for guests and for restaurants." parts={[
    { id: "service", title: "What DineFlow does", body: <p>DineFlow lets guests at a restaurant table open the menu, order and follow their order, and helps the restaurant prepare, serve and bill it. The restaurant, not DineFlow, prepares the food and sets its prices, charges and taxes.</p> },
    { id: "website", title: "This website", body: <p>The screens, menus and conversations shown here are demonstrations with sample data. Sending a form is a request for contact. It does not create an order, an account or a subscription.</p> },
    { id: "ordering", title: "Ordering", body: <p>Orders are for dine-in only. Please give a correct name and mobile number. Some restaurants ask you to confirm the number with a one-time code. An order is accepted when the restaurant accepts it.</p> },
    { id: "paying", title: "Paying and refunds", body: <p>You pay the restaurant after your food is served, in person or into the restaurant's own payment account where it offers online payment. DineFlow does not hold your money. Refunds are decided and made by the restaurant, so please speak to its staff.</p> },
    { id: "assistant", title: "The AI dining assistant", body: <p>The assistant answers from the restaurant's menu and can be wrong. It cannot promise that a dish is free of an allergen. If you have an allergy, ask a member of staff before you order.</p> },
    { id: "restaurants", title: "Restaurants", body: <><p>A restaurant that uses DineFlow is responsible for its menu, prices, allergen information, food safety and taxes, for its staff accounts, and for its dealings with guests.</p><p>Subscription price, billing period, limits and features are those of the plan agreed with DineFlow and shown on the invoice. A plan starts, renews or changes when its invoice is paid.</p></> },
    { id: "fair-use", title: "Fair use", body: <p>Do not misuse the service: no false orders, no attempts to reach another restaurant's or guest's data, and nothing that disturbs the service for others. We may suspend an account that does so.</p> },
    { id: "questions", title: "Questions", body: <p>Write to us through <Reach />. How we handle personal data is described in the <Go to="/privacy" className="font-semibold text-deep underline underline-offset-4">Privacy Policy</Go>.</p> },
  ]} />;
}
