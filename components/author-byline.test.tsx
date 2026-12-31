import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AuthorByline } from "./author-byline";

describe("AuthorByline", () => {
  it("says who wrote the page and links to the author page", () => {
    const html = renderToStaticMarkup(<AuthorByline />);
    expect(html.replace(/<[^>]+>/g, "")).toBe("By Michael");
    expect(html).toContain('href="/author/michael"');
    expect(html).toContain('rel="author"');
  });
});
