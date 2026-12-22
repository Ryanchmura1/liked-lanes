# Melody charts

Builds `charts.json`: levels that follow the vocals or lead instrument, for songs whose files are at hand. Notes only, no audio.
The scripts use a work folder (`MELODY_WORK`, default `/root/w`; `sep.py`, `synth*.py` and `old.js` have that path written in) holding
`songs.json` ([{i, file, size, folder}]), `audio/NN.mp3`, `wav/NN.wav` (44.1 kHz stereo, made with ffmpeg), `models/955717e8-8726e21a.th`
(htdemucs, from dl.fbaipublicfiles.com/demucs/hybrid_transformer/) and empty `stems/ tr/ ch/ old/ f0/`. Python: torch, demucs, librosa, onnxruntime, basic-pitch (--no-deps), pretty_midi, mir_eval, resampy.

1. `sep.py stems 1 wav/*.wav`: split into vocals, other, bass, drums (4 processes on 4 cores: about 50 minutes for 58 songs)
2. `transcribe.py NN...`: note events per part, tempo and bar grid -> `tr/`
3. `chart.py NN...`: picks the lead part per half bar, thins it per difficulty, sets lanes by melodic contour -> `ch/`
4. `export.py charts.json`

`synth.py` + `synthcheck.py` test the chain on a tune with a known melody. `cmp.py` compares lane direction with the sung pitch (pYIN, not used by the builder) against `old.js`, the automatic levels.
