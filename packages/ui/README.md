# `@quiverlauncher/ui` — Shared UI Component Registry

Pure Tailwind CSS v4 presentation primitives and semantic design tokens shared between **Quiver Launcher** (`apps/launcher`) and **quiverlauncher.com** (`launcher/` git submodule).

## Decision Rule (Read Before Building Any UI)

1. **Share by default**: If a component renders domain UI that exists (or belongs) in both desktop and web — app cards, shelves, featured heroes, KPI strips, releases timelines & filters, player feedback/reviews, discussions, media galleries, AI-use disclosures, badges, or shared form/dialog controls — **build it here first** as a pure Tailwind v4 component (data & callbacks via props, never importing Tauri IPC, Convex hooks, or app stores).
2. **Tailwind CSS v4 only**: Style every new and updated component with Tailwind v4 utilities using the semantic tokens in `src/theme.css` (`bg-bg`, `bg-panel`, `bg-card`, `bg-field`, `bg-button`, `border-line`, `border-line-strong`, `text-fg`, `text-strong`, `text-text-2`, `text-muted`, `text-accent`, `text-link`, `text-green`, `text-minor`, `text-caution`, `text-danger`, `bg-accent-soft`, `bg-chip-bg`, `border-chip-line`, `text-chip-fg`).
3. **Self-contained**: Never rely on app-only classes from `apps/launcher/src/app.css` or `quiverlauncher.com/src/styles.css` inside `packages/ui/src/*.tsx` (enforced by `src/self-contained.test.ts`).

## Existing Shared Exports

| Entrypoint | Exports |
|---|---|
| `@quiverlauncher/ui` (`src/index.tsx`) | `Artwork`, `Card`, `PlatformIcons`, `Score`, `ReleaseBadge`, `BasedOn`, `AiChip`, `SourcedImage`, `OS_ICONS`, `OS_NAMES`, `fullDate`, `relativeDate`, artwork source helpers |
| `@quiverlauncher/ui/controls` (`src/controls.tsx`) | `Button`, `Field`, `Panel`, `Dialog` |
| `@quiverlauncher/ui/discover` (`src/discover.tsx`) | `Featured`, `Shelf` |
| `@quiverlauncher/ui/feedback` (`src/feedback.tsx`) | `FeedbackFilterBar`, `HowItRunsCard`, `ResultBadge`, `ReviewAvatar`, `ReviewSpecsLine`, `REVIEW_TIERS`, `REVIEW_RESULTS`, `SHORT_REVIEW_RESULTS`, `REVIEW_DOT_CLASS`, `REVIEW_TONE_CLASS` |
| `@quiverlauncher/ui/releases` (`src/releases.tsx`) | `ReleaseFilterBar`, `ReleaseTimelineItem`, `ReleaseRunGroup`, `releaseKindOf`, `buildReleaseTimeline`, `groupReleaseRuns` |
| `@quiverlauncher/ui/discussions` (`src/discussions.tsx`) | `DiscussionAvatar`, `DiscussionFlags`, `DiscussionHiddenNotice`, `DiscussionName`, `DiscussionBodyText` |
| `@quiverlauncher/ui/media` (`src/media.tsx`) | `MediaGallery`, `MEDIA_KIND_LABELS`, `thumbnailUrl`, `youtubeUrl`, `youtubeNoCookieEmbedUrl` |
| `@quiverlauncher/ui/ai-use` (`src/ai-use.tsx`) | `AiUseBadge`, `AiUseEvidence` |
| `@quiverlauncher/ui/kpi` (`src/kpi.tsx`) | `KpiStrip`, `KpiCard` |
| `@quiverlauncher/ui/markdown` (`src/markdown.tsx`) | `Markdown` (GitHub-flavored Markdown + alert blocks) |
| `@quiverlauncher/ui/tokens.css` | Shared light/dark CSS custom properties & scales |
| `@quiverlauncher/ui/theme.css` | Shared Tailwind CSS v4 `@theme inline` semantic token mapping |
