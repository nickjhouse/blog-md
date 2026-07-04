// Shown instantly when navigating to /search (force-dynamic, so the server
// round-trip is unavoidable). Without this, pressing Search gave no visual
// feedback until results arrived. Skeleton mirrors the results layout.
export default function SearchLoading() {
  return (
    <section className="animate-pulse" aria-hidden="true">
      {/* heading */}
      <div className="h-8 w-32 rounded-sm bg-(--hover)" />
      {/* search box */}
      <div className="mt-6 h-10 max-w-lg rounded-md bg-(--hover)" />
      {/* result count line */}
      <div className="mt-8 h-3 w-40 rounded-sm bg-(--hover)" />
      {/* result rows */}
      <div className="mt-4 space-y-6">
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
