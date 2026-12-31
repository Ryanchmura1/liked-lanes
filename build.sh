cd /root/w/v36; O=/root/w/site3/taptap-hero; [ -d $O.v35 ] || cp -r $O $O.v35; rm -rf $O/art $O/*-3[05].* $O/world-3* $O/app-3* $O/listen-3* $O/style-3*; mkdir -p $O/art/f
cat src/1-core.js src/2-ride.js src/3-record.js src/4-ui.js > app.js; node --check app.js || exit 1
cp app.js $O/app-36.js; cat places.js world.js > $O/world-35.js; cp analysis.js $O/analysis-36.js; cp groove.js $O/groove-35.js; cp style-36.css charts-35.json $O/; cp art/tiles-34.png art/sky-34.png art/fine-35.webp $O/art/; cp art/f/archivo.woff2 $O/art/f/
cp listen.js $O/listen-36.js; mkdir -p $O/songs; cp songs/*.mp3 $O/songs/
sed 's#<!--HEAD-->#<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/icons/icon-180.png">#; s#<!--TAIL-->#<script src="/arcade-home.js"></script><script>if("serviceWorker" in navigator)navigator.serviceWorker.register("/sw.js").catch(function(){});</script>#' index.src.html > $O/index.html
echo '{"v":36}' > $O/version.json
