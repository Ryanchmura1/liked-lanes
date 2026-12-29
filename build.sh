cd /root/w/v31; O=/root/w/site3/taptap-hero; [ -d $O.v24 ] || cp -r $O $O.v24; mkdir -p $O/art/f
cat src/1-core.js src/2-ride.js src/3-record.js src/4-ui.js > app.js; node --check app.js || exit 1
cp app.js $O/app-31.js; cp world.js $O/world-31.js; cp analysis.js $O/analysis-30.js; cp groove.js $O/groove-31.js; cp style-31.css charts-31.json $O/; cp art/world.bin art/*.webp $O/art/; cp art/f/* $O/art/f/
sed 's#<!--HEAD-->#<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/icons/icon-180.png">#; s#<!--TAIL-->#<script src="/arcade-home.js"></script><script>if("serviceWorker" in navigator)navigator.serviceWorker.register("/sw.js").catch(function(){});</script>#' index.src.html > $O/index.html
echo '{"v":31}' > $O/version.json; mkdir -p /root/w/site3/lib; cp -n /tmp/three.min.js /root/w/site3/lib/
