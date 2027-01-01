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
  it("can leave the picture undrawn until it is pressed", () => {
    expect(JSON.stringify(ShareStrip({ ...picture, imagePrewarm: false }))).toContain('"prewarm":false');
  });

  it("offers the page link only when it is given one", () => {
    const without = renderToStaticMarkup(<ShareStrip {...picture} />);
    expect(without).toContain("Copy image link");
    expect(without).not.toContain("Copy page link");
    const withPage = renderToStaticMarkup(
      <ShareStrip {...picture} pageHref="/p" pageNoun="Page link" pageAriaLabel="Copy page link: x" />,
    );
    expect(withPage).toContain("Copy page link");
  });

  it("hands the picture button its no address rule", () => {
    const strip = ShareStrip({ ...picture, imageLinkFallback: false });
    expect(JSON.stringify(strip)).toContain('"linkFallback":false');
    expect(JSON.stringify(ShareStrip(picture))).not.toContain('"linkFallback":false');
  });

  it("leaves out the image link when it is given no words for it", () => {
    const html = renderToStaticMarkup(<ShareStrip {...picture} imageLinkAriaLabel={undefined} />);
    expect(html).toContain("Copy image: x");
    expect(html).not.toContain("Copy image link");
  });
});
