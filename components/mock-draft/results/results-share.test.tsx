import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { results } from "./results-fixtures";
import { ResultsView } from "./results-view";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("../share/share-card-control", () => ({
  ShareCardControl: (props: object) => <pre>{JSON.stringify(props)}</pre>,
}));

const draw = (over: Parameters<typeof results>[0] = {}) => renderToStaticMarkup(<ResultsView {...results(over)} />);

it("hands the control the team's name, never the account's", () => {
  const html = draw({ share: "failed" });
  expect(html).toContain("&quot;defaultName&quot;:&quot;Sam&#x27;s team&quot;");
  expect(html).toContain("&quot;initial&quot;:&quot;failed&quot;");
  expect(html).toContain("/mock-draft/ABC123/results/image?seat=2");
  const seats = results().seats.map((seat) => ({ ...seat, teamName: null }));
  expect(draw({ seats })).toContain("&quot;defaultName&quot;:&quot;Team 2&quot;");
});

it("gives a watcher no control", () => {
  expect(draw({ mySeat: null })).not.toContain("<pre>");
});
