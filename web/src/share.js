// "Share" makes a picture of a deal in the browser and opens the phone's share sheet
// (iMessage, Instagram story, save to Photos). Nothing is uploaded anywhere.
import { esc } from "./ui.js";

export function shareButton({ title, price, was = "", lines = [], path }) {
  return `<button class="ghost small share" type="button" data-title="${esc(title)}" data-price="${esc(price)}" data-was="${esc(was)}"
    data-lines="${esc(lines.join("|"))}" data-path="${esc(path)}" onclick="shareDeal(this)">Share</button>`;
}

export const SHARE_SCRIPT = `<script>
function shareDeal(b){var d=b.dataset,W=1080,H=1350,c=document.createElement("canvas");c.width=W;c.height=H;var x=c.getContext("2d");
x.fillStyle="#141416";x.fillRect(0,0,W,H);x.fillStyle="#f0f0ee";x.font="800 46px system-ui,-apple-system,sans-serif";x.fillText("FareFall",80,130);
x.fillStyle="#a0a0a6";x.font="600 34px system-ui,-apple-system,sans-serif";x.fillText("Flight deal",80,250);
x.fillStyle="#f0f0ee";x.font="800 92px system-ui,-apple-system,sans-serif";var t=d.title,y=360;
t.split(" to ").forEach(function(p,i){x.fillText((i?"to ":"")+p,80,y);y+=110});
x.fillStyle="#6cc398";x.font="900 200px system-ui,-apple-system,sans-serif";x.fillText(d.price,72,y+170);
if(d.was){x.fillStyle="#a0a0a6";x.font="600 48px system-ui,-apple-system,sans-serif";x.fillText(d.was,80,y+250)}
x.fillStyle="#f0f0ee";x.font="500 40px system-ui,-apple-system,sans-serif";var ly=y+350;(d.lines||"").split("|").filter(Boolean).forEach(function(l){x.fillText(l,80,ly);ly+=62});
x.fillStyle="#a0a0a6";x.font="600 34px system-ui,-apple-system,sans-serif";x.fillText(location.host+d.path,80,H-90);
var url=location.origin+d.path;c.toBlob(function(blob){var f=new File([blob],"farefall-deal.png",{type:"image/png"});
if(navigator.canShare&&navigator.canShare({files:[f]})){navigator.share({files:[f],title:d.title,text:d.title+" "+d.price+" "+url}).catch(function(){})}
else if(navigator.share){navigator.share({title:d.title,text:d.title+" "+d.price,url:url}).catch(function(){})}
else{var a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="farefall-deal.png";a.click()}},"image/png")}
</script>`;
