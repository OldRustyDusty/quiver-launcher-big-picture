// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { MediaGallery, thumbnailUrl, youtubeUrl } from "./media";
import { KpiCard, KpiStrip } from "./kpi";
import { FeedbackFilterBar, HowItRunsCard, ResultBadge, ReviewAvatar, SpecsLine } from "./feedback";
import { ReleaseFilterBar, ReleaseRunGroup, ReleaseTimelineItem, buildReleaseTimeline, groupReleaseRuns, releaseKindOf } from "./releases";
import { AiUseCompactRow, AiUseEvidencePanel, aiUseFindings } from "./ai-use";
import { DiscussionAuthorName, DiscussionFlags, DiscussionHiddenNote, Linkified } from "./discussions";

afterEach(cleanup);

describe("shared MediaGallery", () => {
  const videos = [
    { youtubeId: "abc12345678", kind: "trailer" as const, title: "Launch trailer", start: 15 },
    { youtubeId: "def87654321", kind: "gameplay" as const, title: "60fps gameplay" },
  ];

  it("renders lazy thumbnails, filters by kind, and swaps to iframe on play", () => {
    const onPlay = vi.fn();
    const { getByRole, container } = render(<MediaGallery videos={videos} onPlay={onPlay} />);
    expect(thumbnailUrl("abc12345678")).toContain("abc12345678/hqdefault.jpg");
    expect(youtubeUrl(videos[0]!)).toBe("https://www.youtube.com/watch?v=abc12345678&t=15s");
    expect(container.querySelectorAll("figure")).toHaveLength(2);

    fireEvent.click(getByRole("button", { name: /Gameplay/ }));
    expect(container.querySelectorAll("figure")).toHaveLength(1);

    fireEvent.click(getByRole("button", { name: "Play 60fps gameplay" }));
    expect(onPlay).toHaveBeenCalledWith(videos[1], 1);
    expect(container.querySelector("iframe")?.getAttribute("src")).toContain("def87654321");
  });
});

describe("shared KpiStrip & KpiCard", () => {
  it("renders static and clickable KPI cards", () => {
    const onClick = vi.fn();
    const { getByRole, getByText } = render(
      <KpiStrip label="Summary">
        <KpiCard label="Version" primary="v1.2.0" subtitle="Verified" onClick={onClick} />
        <KpiCard label="Platforms" primary="Windows, Linux" />
      </KpiStrip>,
    );
    expect(getByText("v1.2.0")).toBeTruthy();
    expect(getByText("Windows, Linux")).toBeTruthy();
    fireEvent.click(getByRole("button", { name: /Version/ }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("shared Feedback primitives", () => {
  it("renders ResultBadge, SpecsLine, ReviewAvatar, HowItRunsCard, and FeedbackFilterBar", () => {
    const onOpen = vi.fn();
    const onTier = vi.fn();
    const { getByRole, getAllByRole, getByText } = render(
      <>
        <ResultBadge result="runs" />
        <SpecsLine specs={{ osVersion: "Windows 11", cpu: "Ryzen 7", ramGb: 32 }} specsPublic={false} />
        <ReviewAvatar name="Alice" />
        <HowItRunsCard runs={8} issues={2} minor={1} broken={0} onOpen={onOpen} />
        <FeedbackFilterBar
          counts={{ runs: 8, minor: 1, major: 1, broken: 0 }}
          total={10}
          tierFilter="all"
          onTierChange={onTier}
          showSmartFilters
          myOs="windows"
          onMyOsToggle={() => {}}
          onWrittenToggle={() => {}}
        />
      </>,
    );
    expect(getByText(/Windows 11 · Ryzen 7 · 32 GB RAM/)).toBeTruthy();
    expect(getByText("Not shown to other players")).toBeTruthy();
    expect(getByText("A")).toBeTruthy();

    fireEvent.click(getByRole("button", { name: /See all player feedback/ }));
    expect(onOpen).toHaveBeenCalledWith();
    const majorButtons = getAllByRole("button", { name: /Major issues/i });
    expect(majorButtons).toHaveLength(2);
    fireEvent.click(majorButtons[0]!);
    expect(onOpen).toHaveBeenCalledWith("major");
    fireEvent.click(majorButtons[1]!);
    expect(onTier).toHaveBeenCalledWith("major");
  });
});

describe("shared Releases timeline & grouping", () => {
  const list = [
    { version: "nightly-2026-12-10", prerelease: true, releasedAt: Date.UTC(2026, 11, 10) },
    { version: "nightly-2026-12-09", prerelease: true, releasedAt: Date.UTC(2026, 11, 9) },
    { version: "v1.0.0", prerelease: false, releasedAt: Date.UTC(2026, 11, 1) },
  ];

  it("classifies release kinds, groups consecutive nightly runs, and builds timeline marks", () => {
    expect(releaseKindOf(list[0]!)).toBe("nightly");
    expect(releaseKindOf({ version: "v1.0.0-beta.1", prerelease: true })).toBe("beta");
    expect(releaseKindOf(list[2]!)).toBe("stable");

    const { rows, hasRuns } = groupReleaseRuns(list, true);
    expect(hasRuns).toBe(true);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.kind).toBe("run");

    const timeline = buildReleaseTimeline(rows, (r) => (r.kind === "single" ? r.release.releasedAt : r.items[0]?.releasedAt));
    expect(timeline[0]?.mark?.day).toBe(10);
    expect(timeline[1]?.mark?.day).toBe(1);

    const onToggle = vi.fn();
    const { getByRole, getByText } = render(
      <>
        <ReleaseFilterBar total={3} kindCounts={{ stable: 1, beta: 0, nightly: 2 }} kindFilter="all" onKindChange={() => {}} showGroupToggle groupRuns onGroupToggle={() => {}} />
        <ReleaseTimelineItem mark={timeline[0]?.mark} showRail>
          <ReleaseRunGroup runKind="nightly" count={2} firstVersion="nightly-2026-12-10" lastVersion="nightly-2026-12-09" open={false} onToggle={onToggle}>
            <span>Inner</span>
          </ReleaseRunGroup>
        </ReleaseTimelineItem>
      </>,
    );
    expect(getByText(/2 nightly builds/)).toBeTruthy();
    fireEvent.click(getByRole("button", { name: /2 nightly builds/ }));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});

describe("shared AI Use & Discussions primitives", () => {
  it("renders AI use findings and evidence", () => {
    const ai = {
      level: "assisted" as const,
      source: "developer" as const,
      checkedAt: Date.UTC(2026, 5, 1),
      evidence: [{ kind: "readme", detail: "README mentions Copilot", url: "https://example.com/readme" }],
    };
    expect(aiUseFindings(ai).label).toBe("AI-assisted");
    const onToggle = vi.fn();
    const { getByRole, getByText } = render(
      <>
        <AiUseCompactRow ai={ai} evidenceOpen={false} onToggleEvidence={onToggle} />
        <AiUseEvidencePanel ai={ai} />
      </>,
    );
    fireEvent.click(getByRole("button", { name: /Evidence/ }));
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(getByText("README mentions Copilot")).toBeTruthy();
  });

  it("renders Linkified URLs, author badges, flags, and hidden notes", () => {
    const { getByRole, getByText } = render(
      <>
        <Linkified text="See https://quiverlauncher.com/apps/test for info." />
        <DiscussionAuthorName author={{ userId: "u1", author: "Dev", badge: "developer" }} me="u1" />
        <DiscussionFlags pinned locked />
        <DiscussionHiddenNote post={{ underReview: true }} />
      </>,
    );
    expect(getByRole("link", { name: "https://quiverlauncher.com/apps/test" })).toBeTruthy();
    expect(getByText("Developer")).toBeTruthy();
    expect(getByText("You")).toBeTruthy();
    expect(getByText("Pinned")).toBeTruthy();
    expect(getByText("Locked")).toBeTruthy();
    expect(getByText(/waiting for Quiver staff/)).toBeTruthy();
  });
});
