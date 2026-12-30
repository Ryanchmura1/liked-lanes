cd /root/w/bin; for c in 0 1 2 3; do node mk.js $(seq -f %02g $c 4 57) > /tmp/mk$c & done; wait; ../venv/bin/python charts34.py; ../venv/bin/python gaps.py ../v34/charts-34.json
