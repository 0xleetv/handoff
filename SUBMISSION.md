# Handoff — Team Assistant That Picks Up Where You Left Off

WaytoAGI Open Innovation · OceanBase New Year Hackathon
Challenge: **Build a Team Assistant That Picks Up Where You Left Off** (PowerContext)

Built by Adeniyi Kolawole ([@0xleetv](https://github.com/0xleetv))

## Problem

Every agent session ends the same way: someone types a wall of text for whoever picks up next, and half of it is lost. The handoff lives in chat history, not in the system the next session actually reads.

## What Handoff does

Handoff makes the handoff itself a first-class object. One screen holds the objective, what was decided, the next step and the constraints. One tap on **Seal** commits it into PowerContext memory as a single handoff artifact. The next session taps **Pick up** and the whole state of the work comes back straight from memory.

## How it runs on PowerContext (1.6.5)

- Scopes, one per session; the app re-adopts its scope id after a container restart and keeps working
- `POST /v1/memory/remember` for every line in the form, each cited back to its artifact
- `POST /v1/handoff/commit` with a prepared handoff (`powercontext.prepared-handoff.v1`) to seal
- `POST /v1/handoff-reports/get` in exact mode to pick up
- `POST /v1/memory/search` and `entries/list` for the lookup view
- Dashboard enabled for scope state

## Try it

- **Live app:** https://justlee-handoff.hf.space — open it, fill the form, tap Seal; open a fresh tab and tap Pick up.
- **Source:** https://github.com/0xleetv/handoff
- **Demo video (2:57):** https://github.com/0xleetv/handoff/releases/download/demo-video/handoff-demo.mp4 (also on YouTube: https://youtube.com/shorts/OCf_IekOMOk)
- **Submission on the hackathon issue:** https://github.com/oceanbase/powercontext/issues/3630#issuecomment-8279297003

## Verified

The live app answered HTTP 200 on a check from outside the author's machine, Fri Jan 1, 2027.

## Known limits

- Single-user demo: no authentication
- The demo scenario is the scripted onboarding-page build shown in the video
- PowerContext runs remotely, so pickup needs the network
- The container-restart self-heal was observed during development, not stress-tested
