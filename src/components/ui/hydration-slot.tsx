"use client";

/**
 * Wrap a layout's `{children}` in this when they sit directly inside a plain
 * HTML element (`<div>{children}</div>`).
 *
 * Why: a layout and its page are streamed to the browser as separate pieces.
 * When the page's piece arrives a moment after the layout's, React pauses on
 * the layout's wrapper element and then retries it. On the retry it has
 * already stepped INSIDE that element, so it compares the wrapper against its
 * own first child, decides the server HTML is wrong (React error #418) and
 * throws the whole page away to render it again in the browser. It showed up
 * on roughly 1 in 15 dashboard loads, production builds only.
 *
 * With a component between the element and the children, React pauses on the
 * component instead, where there is nothing to mis-compare. Renders no markup.
 */
export function HydrationSlot({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
