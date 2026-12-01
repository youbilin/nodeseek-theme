// Dev-only: list elements that overflow the viewport horizontally.
//   NS_VIEWPORT=390x844x2 node dev/probe-overflow.mjs apple https://www.nodeseek.com/post-1091429-1
import { spawnSync } from 'node:child_process';
const [bundle, url] = process.argv.slice(2);
const js = `(()=>{const out=[];const vw=innerWidth;document.querySelectorAll('[class*=ns-]').forEach(e=>{const r=e.getBoundingClientRect();if(r.width&&(r.right>vw+1||r.left<-1))out.push(e.tagName+'.'+String(e.className).slice(0,60)+' L'+Math.round(r.left)+' R'+Math.round(r.right)+' W'+Math.round(r.width))});return out.slice(0,30)})()`;
const r = spawnSync(process.execPath, [import.meta.dirname + '/run.mjs', bundle, url], {
  env: { ...process.env, NS_STEPS: JSON.stringify([{ eval: js }]) },
  encoding: 'utf8',
});
const rep = JSON.parse(r.stdout);
console.log(Object.values(rep).find(Array.isArray) ?? rep);
