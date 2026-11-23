import { Suspense, use, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import style from './Layout.module.css';
import { ErrorBoundary } from './ErrorBoundary';
import AuthGuard from './AuthGuard';
import { browser } from 'react-dom';

const links = [
  { to: '/', label: 'Home' },
  { to: '/about', label: 'About' },
  { to: '/users', label: 'Users' }
];

const Layout = () => {
  const { pathname } = useLocation()
  return (
    <div className={style.layout}>
      <div className={style.container}>
        <nav className={style.nav}>
          {links.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) => (isActive ? `${style.link} ${style.active}` : style.link)}
              prefetch='intent'
            >
              {label}
            </NavLink>
          ))}
        </nav>
        <Suspense>
          <Login />
        </Suspense>
      </div>
      <main className={style.main}>
        {/* Stays mounted across navigations, so router transitions keep the old page until the next chunk loads */}
        <Suspense fallback={<p>Loading Layout...</p>}>
          <ErrorBoundary resetKeys={[pathname]}>
            <Outlet />
          </ErrorBoundary>
        </Suspense>
      </main>
    </div>
  );
};

const Login = () => {
  use(browser())
  const [isAuthenticated, setIsAuthenticated] = useState(() => localStorage.getItem("auth") === "true")
  useEffect(() => {
    const handler = () => {
      setIsAuthenticated(true)
    }
    document.addEventListener("login", handler)
    return () => { document.removeEventListener("login", handler) }
  }, [])
  if (isAuthenticated) {
    return (
      <button onClick={() => {
        localStorage.removeItem("auth")
        const logout = new CustomEvent("logout", {});
        document.dispatchEvent(logout)
        setIsAuthenticated(false)
      }}>Logout</button>
    )
  } else {
    return (
      <Link to='/login' >Login</Link>
    )
  }
}

export default Layout;
