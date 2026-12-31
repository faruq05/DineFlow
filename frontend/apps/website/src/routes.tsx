import type { RouteObject } from "react-router-dom";
import { About } from "./pages/About";
import { Contact } from "./pages/Contact";
import { Features } from "./pages/Features";
import { Home } from "./pages/Home";
import { HowItWorks } from "./pages/HowItWorks";
import { Privacy, Terms } from "./pages/Legal";
import { Login } from "./pages/Login";
import { Broken, NotFound } from "./pages/NotFound";
import { Shell } from "./Shell";

export const routes: RouteObject[] = [{
  element: <Shell />, errorElement: <Broken />,
  children: [
    { path: "/", element: <Home /> }, { path: "/about", element: <About /> }, { path: "/features", element: <Features /> }, { path: "/how-it-works", element: <HowItWorks /> },
    { path: "/contact", element: <Contact /> }, { path: "/login", element: <Login /> }, { path: "/privacy", element: <Privacy /> }, { path: "/terms", element: <Terms /> }, { path: "*", element: <NotFound /> },
  ],
}];
