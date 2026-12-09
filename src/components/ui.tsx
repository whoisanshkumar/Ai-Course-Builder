import type { ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import type { User } from "../api";

export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, ReactNode> = {
    spark: (
      <>
        <path d="m12 3 1.8 5.8L20 11l-6.2 2.2L12 19l-1.8-5.8L4 11l6.2-2.2L12 3Z" />
        <path d="m19 16 .7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7L19 16Z" />
      </>
    ),
    grid: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" />
      </>
    ),
    book: (
      <>
        <path d="M4 5.5C7 4.3 9.5 4.6 12 6v14c-2.5-1.4-5-1.7-8-.5zM20 5.5c-3-1.2-5.5-.9-8 .5v14c2.5-1.4 5-1.7 8-.5z" />
      </>
    ),
    user: (
      <>
        <circle cx="12" cy="8" r="3" />
        <path d="M5 20a7 7 0 0 1 14 0" />
      </>
    ),
    arrow: (
      <>
        <path d="M5 12h14M14 7l5 5-5 5" />
      </>
    ),
    plus: <path d="M12 5v14M5 12h14" />,
    check: <path d="m5 12 4 4L19 6" />,
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    logout: (
      <>
        <path d="M10 4H5v16h5M14 8l4 4-4 4M8 12h10" />
      </>
    ),
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}
export function Brand() {
  return (
    <Link className="brand" to="/">
      <span className="brand-mark">
        <Icon name="spark" size={19} />
      </span>
      <span>
        course<span className="brand-light">craft</span>
        <small>AI LEARNING STUDIO</small>
      </span>
    </Link>
  );
}
export function ErrorText({ error }: { error: unknown }) {
  return error ? (
    <p role="alert" className="error">
      {error instanceof Error ? error.message : String(error)}
    </p>
  ) : null;
}
export function Layout({
  user,
  onLogout,
  notice,
  children,
}: {
  user: User;
  onLogout: () => void;
  notice?: string;
  children: ReactNode;
}) {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Brand />
        <div className="side-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Workspace">
          <NavLink to="/dashboard">
            <Icon name="grid" /> Dashboard
          </NavLink>
          <NavLink to="/library">
            <Icon name="book" /> My courses
          </NavLink>
          <NavLink to="/profile">
            <Icon name="user" /> Profile & settings
          </NavLink>
        </nav>
        <div className="side-tip">
          <span className="tip-icon">
            <Icon name="spark" />
          </span>
          <strong>
            A little curiosity
            <br />
            goes a long way.
          </strong>
          <p>Turn what you want to learn into a path forward.</p>
          <Link to="/create">
            Create a course <Icon name="arrow" size={16} />
          </Link>
        </div>
        <div className="side-user">
          <span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span>
          <span>
            <strong>{user.name}</strong>
            <small>{user.email}</small>
          </span>
          <button onClick={onLogout} title="Log out" aria-label="Log out">
            <Icon name="logout" size={18} />
          </button>
        </div>
      </aside>
      <main className="main">
        <header className="mobile-header">
          <Brand />
          <nav aria-label="Mobile workspace">
            <NavLink to="/dashboard">Dashboard</NavLink>
            <NavLink to="/library">Courses</NavLink>
            <Link to="/profile">Profile</Link>
            <button onClick={onLogout}>Log out</button>
          </nav>
        </header>
        {notice && (
          <p role="alert" className="workspace-notice">
            {notice}
          </p>
        )}
        {children}
      </main>
    </div>
  );
}

export function LoadingCards({
  label = "Loading courses…",
}: {
  label?: string;
}) {
  return (
    <div role="status" className="loading-area">
      <span>{label}</span>
      <div className="loading-grid" aria-hidden="true">
        {[1, 2, 3].map((n) => (
          <div className="loading-card" key={n}>
            <div />
            <span />
            <span />
          </div>
        ))}
      </div>
    </div>
  );
}
