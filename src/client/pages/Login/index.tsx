
import { useLocation, useNavigate } from "react-router";
import style from "./index.module.css"

const About = () => {
  const location = useLocation();
  const navigate = useNavigate()
  return (
    <section className={style.container}>
      <title>Webpack SSR Template - Login</title>
      <h1>Login</h1>
      <button onClick={() => {
        localStorage.setItem("auth", "true")
        const login = new CustomEvent("login", {});
        document.dispatchEvent(login)
        navigate(location?.state?.from || "/")
      }}>Login</button>
    </section>
  );
};

export default About;
