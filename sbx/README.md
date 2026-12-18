# Docker SBX

This project is now using a combination of Docker sbx and the pi-sbx plugin. The
pi-sbx plugin splits how Pi executes commands: all normal operations run on the
user's computer as normal, but all tool usage (bash, read, etc.) is routed to a
Docker sbx. This allows me to provide a level of filesystem protection (the sbx
is limited in what it can see) as well as network protecting (sbx allows you to
define and adjust the policy for either all sandboxes or specific ones). And
these protections should be applied, even if the tool within sbx is calling a
Docker image.

I have had to make a few small changes to the default sbx creation:

- By default, it has a quota 10GB for Docker within a specific sbx, which proved too small for one of my work situations.
- I found it necessary to add some additional tools to my sbx using a mixin (also called a kit).

But here's an example of how I create a sandbox

```bash
➜ DOCKER_SANDBOXES_DOCKER_SIZE=20g sbx create \
  --name personal \
  --template docker.io/sbx/shell-docker-image:latest --kit ~/code/personal/local-llm-stack/sbx/mixins/local shell "$PWD"

    ○ shell — now ships as a kit; resolving docker.io/sbx/shell:latest
```

My mixin is also included here.

Some useful mixins to consider:

- [Ruby mixin](https://github.com/nicklozon/sbx-ruby-mixin) `--kit lulzon/ruby --kit-arg ruby.version=4.2.4` (default 3.4)

Check things out on [awesome-sbx-mixins](https://github.com/ajeetraina/awesome-docker-sbx/)
