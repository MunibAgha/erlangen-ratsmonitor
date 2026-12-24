import { TanStackDevtools } from "@tanstack/react-devtools";
import type { QueryClient } from "@tanstack/react-query";
import { ReactQueryDevtoolsPanel } from "@tanstack/react-query-devtools";
import { HeadContent, Scripts, createRootRouteWithContext } from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import type { ReactNode } from "react";

import { DEFAULT_APP_NAME } from "@/app-name";
import { contributedRootScreens } from "@/root-screens-source";
import { WEB_APP_BACKGROUND, WEB_APP_MANIFEST_PATH } from "@/web-app-manifest";

import appCss from "@/index.css?url";

export interface RouterContext {
  queryClient: QueryClient;
  /** Where `/` sends the user; see `landing.ts`. */
  landingPath: () => string | undefined;
  /** The app's display name; see `app-name.ts`. Absent only in a test's hand-built router. */
  appName?: string;
}

const RootDocument = ({ children }: { children: ReactNode }) => {
  return (
    <html lang="de" dir="ltr" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <TanStackDevtools
          plugins={[
            {
              name: "TanStack Router",
              render: <TanStackRouterDevtoolsPanel />,
            },
            { name: "TanStack Query", render: <ReactQueryDevtoolsPanel /> },
          ]}
        />
        <Scripts />
      </body>
    </html>
  );
};

export const Route = createRootRouteWithContext<RouterContext>()({
  // The locale the root screens speak (`root-screens.tsx`). The server resolves it per request and
  // the browser hydrates with that answer, as the router carries `beforeLoad`'s context; in the
  // browser it re-runs on each navigation and `router.invalidate()`, so a language switch shows.
  beforeLoad: () => ({ locale: contributedRootScreens.resolveLocale() }),
  head: ({ match }) => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: match.context.appName ?? DEFAULT_APP_NAME },
      {
        name: "apple-mobile-web-app-title",
        content: match.context.appName ?? DEFAULT_APP_NAME,
      },
      { name: "theme-color", content: WEB_APP_BACKGROUND },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      // The Mistral apps gateway answers 401 to a request without the session cookie, which a
      // manifest fetch leaves out unless asked: the app could then not be installed.
      {
        rel: "manifest",
        href: WEB_APP_MANIFEST_PATH,
        crossOrigin: "use-credentials",
      },
    ],
  }),
  shellComponent: RootDocument,
});
