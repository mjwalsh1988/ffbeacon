import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ShareStrip } from "./share-strip";

const picture = {
  id: "s",
  imageHref: "/i",
  imageDescription: "d",
  imageAriaLabel: "Copy image: x",
  imageLinkAriaLabel: "Copy image link: x",
};

describe("ShareStrip", () => {
  it("offers the page link only when it is given one", () => {
    const without = renderToStaticMarkup(<ShareStrip {...picture} />);
    expect(without).toContain("Copy image link");
    expect(without).not.toContain("Copy page link");
    const withPage = renderToStaticMarkup(
      <ShareStrip {...picture} pageHref="/p" pageNoun="Page link" pageAriaLabel="Copy page link: x" />,
    );
    expect(withPage).toContain("Copy page link");
  });
});
