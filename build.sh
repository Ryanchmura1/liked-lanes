cd /root/w/v33; O=/root/w/site3/taptap-hero; [ -d $O.v32 ] || cp -r $O $O.v32; rm -rf $O/art $O/*-32.* $O/world-3* $O/app-3*; mkdir -p $O/art/f
cat src/1-core.js src/2-ride.js src/3-record.js src/4-ui.js > app.js; node --check app.js || exit 1
cp app.js $O/app-33.js; cat places.js world.js > $O/world-33.js; cp analysis.js $O/analysis-30.js; cp groove.js $O/groove-33.js; cp style-33.css charts-33.json $O/; cp art/*-3[23].png $O/art/; cp art/f/{jersey,b400,b600,bc6}.woff2 $O/art/f/
sed 's#<!--HEAD-->#<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/icons/icon-180.png">#; s#<!--TAIL-->#<script src="/arcade-home.js"></script><script>if("serviceWorker" in navigator)navigator.serviceWorker.register("/sw.js").catch(function(){});</script>#' index.src.html > $O/index.html
echo '{"v":33}' > $O/version.json
