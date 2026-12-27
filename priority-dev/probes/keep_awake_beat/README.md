# keep_awake_beat (slice 32)

Does a beat file hold a Lightning studio awake, and does a SQLite store stay whole
across a studio stop? The result is in
`docs/plans/priority-dev-board/live-e9/slice-32-record.md`.

## Install

Run this from this folder. It installs the beat alone. To check the store too, add
` --writer` after `at_boot.sh` in the line that goes into `on_start.sh`.

```
tar -cf - at_boot.sh sqlite_writer.mjs | ssh lightning '
  d=~/priority-dev-vision/beat-probe; mkdir -p $d/bin; tar -xf - -C $d/bin
  cp ~/.lightning_studio/on_start.sh $d/on_start.sh.bak
  echo "bash \"\$HOME/priority-dev-vision/beat-probe/bin/at_boot.sh\"" >> ~/.lightning_studio/on_start.sh'
```

## Run

Stop the studio, start it, and open no connection to it. Read its state only with
`lightning studio get`, which is not a connection. Also run no test that reaches
the studio. Wait 25 minutes before the read.

## Read and remove

```
ssh lightning 'd=~/priority-dev-vision/beat-probe; cat $d/writer.log; cat $d/beat.log
  cp $d/on_start.sh.bak ~/.lightning_studio/on_start.sh
  tmux kill-session -t beat; tmux kill-session -t writer; rm -rf $d'
```
