export default function NotFound() {
  return (
    <main className="section">
      <div className="wrap">
        <p className="kicker">404</p>
        <h1 className="display">That page is not on the schedule.</h1>
        <p>
          <a href="/jobs">Browse published jobs</a>
        </p>
      </div>
    </main>
  );
}
