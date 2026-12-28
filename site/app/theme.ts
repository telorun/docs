export const THEME_KEY = "telo-docs-theme";

// Runs before first paint: the stored theme, else the system's. `js` marks that scripts run.
export const THEME_SCRIPT = `(function(){var d=document.documentElement,t=null;d.classList.add("js");try{t=localStorage.getItem(${JSON.stringify(THEME_KEY)})}catch(e){}if(t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches))d.classList.add("dark")})()`;
