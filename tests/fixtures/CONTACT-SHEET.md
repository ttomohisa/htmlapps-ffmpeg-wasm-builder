# Contact-sheet test inputs

`generate-contact-sheet-inputs.sh` builds the two 3-second, 8 fps test patterns (one H.264 MP4 remuxed to MPEG-TS; the other encoded directly to TS). At 8 fps the last actual presentation time is 2.875 s, irrespective of the container timestamp origin.

`contact-recorder.webm` was recorded with Chromium MediaRecorder, not remuxed: 96×64 synthetic canvas, alternating red/green every 70 ms, canvas.captureStream(15), MIME `video/webm;codecs=vp8`, timeslice 200 ms, stop after about 1.7 s. It contains no real camera/microphone data. The stored clip has 24 VP8 frames, timestamps 0 to 1.609 s; no Segment Duration or per-frame duration for the last packet. With the last 70 ms interval the measured span is 1.679 s. A fresh real-time recording can have slightly different timestamps.

The browser smoke test writes only the standard track display matrix of a copy of the existing synthetic MP4 for its eight orientation cases. It compares all RGB pixels with a geometric transform of the identity output, and checks timestamps and dimensions using the real runner.
