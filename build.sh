cd /root/w/v34; O=/root/w/site3/taptap-hero; [ -d $O.v33 ] || cp -r $O $O.v33; rm -rf $O/art $O/*-33.* $O/world-3* $O/app-3*; mkdir -p $O/art/f
cat src/1-core.js src/2-ride.js src/3-record.js src/4-ui.js > app.js; node --check app.js || exit 1
cp app.js $O/app-34.js; cat places.js world.js > $O/world-34.js; cp analysis.js $O/analysis-30.js; cp groove.js $O/groove-34.js; cp style-34.css charts-34.json $O/; cp art/*-3[24].png $O/art/; cp art/f/{jersey,b400,b600,bc6}.woff2 $O/art/f/
sed 's#<!--HEAD-->#<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/icons/icon-180.png">#; s#<!--TAIL-->#<script src="/arcade-home.js"></script><script>if("serviceWorker" in navigator)navigator.serviceWorker.register("/sw.js").catch(function(){});</script>#' index.src.html > $O/index.html
echo '{"v":34}' > $O/version.json
