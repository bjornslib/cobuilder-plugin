# Product: Structure tidy step

## Problem

An engineer builds a feature with `/implement:start`. VALIDATE already finds and confirms structure problems in each slice, such as a crowded folder or a boundary edge. But no agent may fix them. GREEN must not touch earlier slices, and after a pass nothing reads the findings. So the folder keeps growing, and the engineer finds the debt only in a later audit.

The same engineer also sees habit-sensors fail in a fresh clone, because its detectors are not installed there.

## Success metric

The follow-on resolve rate of a harder replay, with the tidy work on and off. A follow-on task asks an agent to extend the code that a build left behind. A hidden test decides each task. The metric rises when the tidy work makes the code easier to extend. A second number records the cost: the time and tokens of each tidy slice.

A guard metric: every confirmed finding of a slice ends as a fixed finding or as a recorded backlog slice. The structure gate checks this, so the expected value is 100%.

## Announcement — the blog post before the feature

Your build now cleans up after itself. When VALIDATE confirms a structure problem in code that your epic touches, the build adds a tidy slice before the next one. RED and GREEN move the code without changing what it does, and VALIDATE checks that the tests still count the same. A problem in other code goes to one standing quality program, and you get the list at the end of the work. After two tidy slices in a row, the build asks you first. The install also checks the habit-sensors tools in each clone, and offers to install the missing ones.

## Screens

no UI
