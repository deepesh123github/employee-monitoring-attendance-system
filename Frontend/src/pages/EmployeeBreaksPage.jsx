import EmployeeBreakPanel from '../components/EmployeeBreakPanel';

function EmployeeBreaksPage() {
  return (
    <section className="panel-card" aria-labelledby="employee-breaks-heading">
      <div className="panel-header">
        <div>
          <span className="auth-badge">My Breaks</span>
          <h1 id="employee-breaks-heading" className="auth-title">
            Breaks &amp; History
          </h1>
          <p className="auth-subtitle">
            Start or end breaks and inspect your personal break records. Active breaks pause your
            work and task timers automatically.
          </p>
        </div>
      </div>

      <EmployeeBreakPanel showHistoryTable />
    </section>
  );
}

export default EmployeeBreaksPage;
