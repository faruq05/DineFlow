import "@fontsource-variable/dm-sans";
import "@fontsource-variable/playfair-display/wght-italic.css";
import "@fontsource-variable/plus-jakarta-sans";
import "./index.css";
import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { routes } from "./routes";

const root = document.getElementById("root")!;
const app = <StrictMode><RouterProvider router={createBrowserRouter(routes)} /></StrictMode>;
// The build writes each page's HTML into the file; in development the page starts empty.
if (root.firstElementChild) hydrateRoot(root, app);
else createRoot(root).render(app);
