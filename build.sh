# bash build.sh OUT : writes the finished game into OUT (a copy of the live taptap-hero folder; nothing is removed)
cd "$(dirname "$0")"; O=${1:?where to}; mkdir -p $O/art/f $O/songs $O/looks/art
cat src/1-core.js src/2a-looks.js src/2-ride.js src/3-record.js src/4-ui.js > app.js; node --check app.js || exit 1
cp app.js $O/app-39.js; cp looks-39.js $O/; cp looks/art/* $O/looks/art/                       # looks-39.js: bash looks/build.sh
cat places.js world.js > $O/world-38.js; cp analysis.js $O/analysis-36.js; cp groove.js $O/groove-35.js; cp listen.js $O/listen-36.js; cp render.js style-38.css charts-35.json $O/; cp art/tiles-34.png art/sky-34.png art/fine-35.webp $O/art/; cp art/f/archivo.woff2 $O/art/f/; cp songs/*.mp3 $O/songs/
sed 's#<!--HEAD-->#<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/icons/icon-180.png">#; s#<!--TAIL-->#<script src="/arcade-home.js"></script><script>if("serviceWorker" in navigator)navigator.serviceWorker.register("/sw.js").catch(function(){});</script>#' index.src.html > $O/index.html
echo '{"v":39}' > $O/version.json
