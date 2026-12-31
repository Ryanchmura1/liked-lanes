# a local copy of the site for testing: bash looks/dev.sh /tmp/site
cd "$(dirname "$0")/.."; O=${1:-/tmp/site}; mkdir -p $O/art/f $O/songs $O/looks/art; cat src/1-core.js src/2a-looks.js src/2-ride.js src/3-record.js src/4-ui.js > app.js; node --check app.js || exit 1
cp app.js $O/app-39.js; cat places.js world.js > $O/world-38.js; cp analysis.js $O/analysis-36.js; cp groove.js $O/groove-35.js; cp listen.js $O/listen-36.js; cp render.js style-38.css charts-35.json version.json looks-39.js $O/; cp art/tiles-34.png art/sky-34.png art/fine-35.webp $O/art/; cp art/f/archivo.woff2 $O/art/f/; cp songs/*.mp3 $O/songs/; cp looks/art/* $O/looks/art/
sed 's#<!--HEAD-->##;s#<!--TAIL-->##' index.src.html > $O/index.html
