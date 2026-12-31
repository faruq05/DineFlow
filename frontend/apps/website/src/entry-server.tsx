import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import { createStaticHandler, createStaticRouter, StaticRouterProvider, type StaticHandlerContext } from "react-router-dom";
import { FAQ } from "./faq";
import { routes } from "./routes";
import { NOT_FOUND, PAGES } from "./site";

export { FAQ, NOT_FOUND, PAGES };

/** One page as HTML, for the build. */
export async function render(path: string): Promise<string> {
  const handler = createStaticHandler(routes);
  const context = (await handler.query(new Request(`http://site.local${path}`))) as StaticHandlerContext;
  return renderToString(<StrictMode><StaticRouterProvider router={createStaticRouter(handler.dataRoutes, context)} context={context} hydrate={false} /></StrictMode>);
}
