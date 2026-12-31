/** Every page's address, title and description. The build writes them into each page's HTML; the browser updates them on navigation. */
export interface PageInfo { path: string; title: string; description: string; index?: boolean }
export const PAGES: PageInfo[] = [
  { path: "/", title: "DineFlow | QR ordering and restaurant operations for dine-in", description: "DineFlow connects guests, waiters, kitchen and owners: QR table menus, an AI dining assistant, live orders, kitchen progress and billing for dine-in restaurants." },
  { path: "/about", title: "About DineFlow | Hospitality first, technology second", description: "Why DineFlow exists, the dining room problems it solves, and how it connects guests, waiters, kitchen staff and owners around one order." },
  { path: "/features", title: "Features and FAQ | DineFlow", description: "QR table ordering, AI dining assistant, live order board, kitchen display, menu and tables, staff roles, VAT and service charge billing, and common questions." },
  { path: "/how-it-works", title: "How DineFlow works | Guest journey, restaurant setup and pricing", description: "Follow an order from QR scan to final bill, see how a restaurant is set up, try the AI dining assistant demo and compare subscription plans." },
  { path: "/contact", title: "Contact DineFlow | Book a demo", description: "Book a walkthrough of DineFlow for your restaurant, or ask about onboarding, subscriptions, partnership or support." },
  { path: "/login", title: "Log in | DineFlow", description: "Choose your DineFlow sign-in: restaurant admin, restaurant staff or DineFlow platform admin." },
  { path: "/privacy", title: "Privacy Policy | DineFlow", description: "What DineFlow collects from guests, restaurants and website visitors, why, and how long it is kept." },
  { path: "/terms", title: "Terms of Service | DineFlow", description: "The terms for using the DineFlow website and service." },
];
export const NOT_FOUND: PageInfo = { path: "/404", title: "Page not found | DineFlow", description: "This page does not exist.", index: false };
export const pageInfo = (path: string) => PAGES.find((p) => p.path === (path.replace(/\/+$/, "") || "/")) ?? NOT_FOUND;

export interface NavItem { to: string; label: string; more?: { to: string; label: string; note: string }[] }
export const NAV: NavItem[] = [
  { to: "/", label: "Home" },
  { to: "/about", label: "About" },
  { to: "/features", label: "Features", more: [
    { to: "/features#guest", label: "Guest experience", note: "Scan, browse, order, track" },
    { to: "/features#orders", label: "Orders and kitchen", note: "From new order to served" },
    { to: "/features#management", label: "Restaurant management", note: "Menu, tables, staff, settings" },
    { to: "/features#billing", label: "Billing and payments", note: "VAT, duty, service charge" },
    { to: "/features#faq", label: "FAQ", note: "Answers for restaurant teams" },
  ] },
  { to: "/how-it-works", label: "How It Works", more: [
    { to: "/how-it-works#journey", label: "Guest and restaurant journeys", note: "Every step, both sides" },
    { to: "/how-it-works#ai-assistant", label: "AI dining assistant", note: "Try the demo conversation" },
    { to: "/how-it-works#pricing", label: "Plans and pricing", note: "Compare subscriptions" },
  ] },
  { to: "/contact", label: "Contact Us" },
  { to: "/login", label: "Log In" },
];
