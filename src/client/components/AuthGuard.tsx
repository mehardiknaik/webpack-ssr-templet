import { use, useEffect, useState } from "react";
import { browser } from "react-dom";
import { matchRoutes, Navigate, Outlet, useLocation } from "react-router";
import routes from "../routes";

function AuthGuard() {
    use(browser())
    const location = useLocation()
    const [isAuthenticated, setIsAuthenticated] = useState(() => localStorage.getItem("auth") === "true")


    useEffect(() => {
        const handler = () => {
            setIsAuthenticated(false)
        }
        document.addEventListener("logout", handler)
        return () => { document.removeEventListener("logout", handler) }
    }, [])

    if (!isAuthenticated) {
        return <Navigate to="/login" replace state={{ from: location.pathname }} />;
    }
    return <Outlet />;
}

export default AuthGuard;