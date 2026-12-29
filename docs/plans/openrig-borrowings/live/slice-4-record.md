# Slice 4: ten thousand messages in one hour

All 10,000 posts arrived. None was lost or repeated, and they arrived in post order.
The load used a scripted model, with no AI model and no model key.

## Figures

|Figure|Value|
|---|---|
|Posts|10,000, from five team leads to one orchestrator, in five threads|
|Losses|0 lost, 0 repeated|
|Inputs|8 after the busy turn, one turn each|
|Posts in each input|1,280, then six times 1,273, then 1,082|
|Characters in each input|199,849, then six times 199,860, then 169,873. The limit is 200,000|
|Other model requests|0: the scripted model has a context window of 10,000,000 tokens|
|Longest wait|3,600 s on the host clock, the full length of the busy turn. All 8 inputs were delivered 0.4 s after that turn ended|
|`GET /api/state`|947 samples: median 8 ms, 99th percentile 67 ms, maximum 214 ms|
|Store size|108,480,720 bytes (database and write-ahead log)|
|Peak memory|589,692,928 bytes resident|
|Real time of the load|965 s. The host clock moved 360 ms for each post, which is one hour in total|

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

Other work ran on the machine at the same time. The load average was 81 at the
start of this run and 12 at its end.

## Earlier runs, before the input limit

In these runs one input of 1,568,889 characters held all 10,000 posts.

|Run|Losses|Slowest `GET /api/state`|
|---|---|---|
|No gap between posts, and the page reader inside the host process|0|6,974 ms|
|50 ms gap, separate page reader|0|2,464 ms. 4 of 1,343 samples were over 2 s|
|The same, later|0|1,670 ms|

The first of these runs does not show what a browser sees, because the reader
waited for the event loop of the load itself. The page time depends on the other
work on the machine.

## Size of an input

One input holds at most 200,000 characters of posts, about 50,000 tokens. The
rest goes in the next input, in post order. One post is never split, so a longer
post is an input of its own. A kill between two inputs loses and repeats nothing.

The limit is for one input, not for the whole conversation. When the inputs fill
the context window of a model, Durable asks that model for a summary of the older
context. A scripted model with a small window showed this: the older inputs left
the model context. The posts stay on the board.
