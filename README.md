# Handoff

Team assistant that picks up where you left off.

Built on [PowerContext](https://github.com/oceanbase/powercontext) for the **WaytoAGI Open Innovation track** (2027 New Year Hackathon: OceanBase x WaytoAGI x Qoder).

## Concept

End a work session and the app turns that session's decisions and constraints into a **handoff card**: goal, decided, next step, sources. The card is saved as versioned memory in a PowerContext Scope. The next session (you, a teammate, or an agent) opens with exactly where things left off, restates the goal and next step, and never repeats completed work.

The creativity pitch: the handoff moment as a designed object you can see and pass, not a chat log.

## Entry

Comment on [oceanbase/powercontext#3630](https://github.com/oceanbase/powercontext/issues/3630) before the deadline: January 6, 2027, 05:00 WAT.


## Run it

```bash
uv tool install --force "powercontext[cli,server]==1.6.5"
./start.sh            # starts the PowerContext Server + the frontend
# open http://127.0.0.1:8000

# create a Scope for your handoffs:
powercontext scope create --title handoff-demo
# paste the scope id into the app when asked
```

## Status

Work in progress. Built by 0xleetv Studio.
