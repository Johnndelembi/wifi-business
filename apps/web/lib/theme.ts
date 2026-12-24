/** Signed-out pages use the dark theme before anyone has a saved account preference. */
const KEY = "hashinet-theme";

const SIGNED_OUT = /^\/(sign-in|sign-up)(\/|$)/;

/** Runs before the first paint, in <head>: no flash of the wrong theme. */
export const THEME_SCRIPT = `(function(){var d=document.documentElement;if(/${SIGNED_OUT.source}/.test(location.pathname)){d.dataset.theme="dark";return}try{var t=localStorage.getItem("${KEY}")||"system";d.dataset.theme=t==="system"?(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):t}catch(e){}})()`;
