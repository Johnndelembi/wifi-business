/** Signed-out pages keep their dark treatment; the dashboard defaults to light. */
export const THEME_STORAGE_KEY = "hashinet-theme";

const SIGNED_OUT = /^\/(sign-in|sign-up)(\/|$)/;

/** Runs before the first paint, in <head>: no flash of the wrong theme. */
export const THEME_SCRIPT = `(function(){var d=document.documentElement;if(/${SIGNED_OUT.source}/.test(location.pathname)){d.dataset.theme="dark";return}var t="light";try{if(localStorage.getItem("${THEME_STORAGE_KEY}")==="dark")t="dark"}catch(e){}d.dataset.theme=t})()`;
