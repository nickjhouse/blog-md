// Shown instantly when navigating to /bookmarks (force-dynamic — reflects the
// viewer's latest saved set, so it can't be prerendered). Skeleton mirrors the
// page layout.
export default function BookmarksLoading() {
  return (
    <section className="animate-pulse" aria-hidden="true">
      {/* heading */}
      <div className="h-8 w-28 rounded-sm bg-(--hover)" />
      {/* subline */}
      <div className="mt-3 h-3 w-56 rounded-sm bg-(--hover)" />
      {/* saved rows */}
      <div className="mt-6 space-y-6">
        {[0, 1, 2].map((i) => (
          <div key={i}>
            <div className="h-5 w-3/4 rounded-sm bg-(--hover)" />
            <div className="mt-2 h-3 w-1/2 rounded-sm bg-(--hover)" />
          </div>
        ))}
      </div>
    </section>
  );
}
