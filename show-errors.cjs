const fs = require('fs');
let html = fs.readFileSync('index.html', 'utf8');
const code = `<script>
function showErr(m){var p=document.createElement('pre');p.style.cssText='position:fixed;left:0;right:0;top:0;max-height:70%;overflow:auto;z-index:99999;margin:0;padding:12px;background:#300;color:#fff;font-size:13px;white-space:pre-wrap';p.textContent=m;document.documentElement.appendChild(p)}
addEventListener('error',function(e){showErr((e.error&&e.error.stack)||e.message||('Failed to load '+(e.target&&e.target.src)))},true);
addEventListener('unhandledrejection',function(e){showErr(String(e.reason&&e.reason.stack||e.reason))});
</script>`;
if (!html.includes('showErr')) fs.writeFileSync('index.html', html.replace('<head>', '<head>' + code));
