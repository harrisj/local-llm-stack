# Fence

**I am no longer using fence, but keeping this here if it's useful for other people.**

There are many different approaches for LLM guardrails that will prevent your
agents from nuking your system or hacking other sites. For myself, I wanted
something that was external to my coding harness and also deterministic. For my
needs, I chose [fence](https://github.com/fencesandbox/fence)

This is my fence config. It extends fence's existing `code` configuration with
some additional rules and restrictions based on my needs.

The most important of these are the rules that limit what the pi instance (and
by extension, tools running within it) is able to see. Right now, it blocks all
access except to the files within the current directory and subdirectories
(usually the project root), /tmp and a few places where I need to pull in config
settings.

I also inherit the protection against destructive commands from the "code"
config. The full code config that mine extends can be seen if you run `fence
config show`

## Local Scripts

I've added the following two scripts for convenience. Put them somewhere in your path (in my case they're in ~/.local/bin)

- `fpi` short for `fence pi` with logging to a central place
- `fence-logs` does a tail-f on the fence logs
