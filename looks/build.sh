# bundles looks/src into looks-NN.js. Needs: npm i esbuild three@0.188 (folder in $NM)
cd "$(dirname "$0")/.." && NODE_PATH=${NM:-/home/user/tt/pack/node_modules} ${NM:-/home/user/tt/pack/node_modules}/.bin/esbuild looks/src/index.js --bundle --minify --format=esm --target=es2021 --legal-comments=eof --outfile=looks-39.js
