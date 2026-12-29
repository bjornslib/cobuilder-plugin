# Slice 4: ten thousand messages in one hour

All 10,000 posts arrived. None was lost or repeated, and they arrived in post order.
The load used a scripted model, with no AI model and no model key.

## Figures

|Figure|Value|
|---|---|
|Posts|10,000, from five team leads to one orchestrator, in five threads|
|Losses|0 lost, 0 repeated|
|Turns|1 turn after the busy turn, with one input that holds all posts|
|Other model requests|1: Durable asked for a summary of the older context|
|Longest wait|3,600 s on the host clock, the full length of the busy turn. The input was delivered 0.2 s after that turn ended|
|Size of the one input|1,568,889 characters|
|`GET /api/state`|1,666 samples: median 48 ms, 99th percentile 683 ms, maximum 1,670 ms. No sample reached 2 s|
|Store size|110,841,120 bytes (database and write-ahead log)|
|Peak memory|509,493,248 bytes resident|
|Real time of the load|1,837 s. The host clock moved 360 ms for each post, which is one hour in total|

## Load command

Run it in `priority-dev/hosts/durable`. The script is `board_wake/load_many.ts`.

```
node --import 'data:text/javascript,import{registerHooks}from"node:module";registerHooks({resolve(s,c,next){try{return next(s,c)}catch(e){if(s.startsWith("."))return next(s+".ts",c);throw e}}})' board_wake/load_many.ts 10000
```

One turn of the orchestrator stays open while the five leads post. The script waits
50 ms of real time between two posts. A separate process reads `GET /api/state`
one second after each answer.

## Machine

Apple M4 Pro, 14 cores, 48 GB, macOS 26.6.2, Node v22.22.3.

Other work ran on the machine at the same time. The load average was 97 at the
start of this run and 6 at its end.

## Earlier runs of the same day

|Run|Losses|Slowest `GET /api/state`|
|---|---|---|
|No gap between posts, and the page reader inside the host process|0|6,974 ms|
|50 ms gap, separate page reader|0|2,464 ms. 4 of 1,343 samples were over 2 s, all between 6,316 and 6,400 posts|

The first of these runs does not show what a browser sees, because the reader
waited for the event loop of the load itself. The second run used the same script
as the figures above. So the page time is under 2 s in the last run, but the
margin is small on a busy machine.

## What this does not show

A scripted model accepts an input of any size. The one input here is 1.57 million
characters. A real model can have a context window that is smaller than that.
The slice adds no count limit, so this case stays open.
