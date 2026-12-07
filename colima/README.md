# Colima

Agents are often able to use Docker to bypass file and network sandboxes. This is why the default recommendation is to not allow agent access to Docker. But, I need to work in a repo that relies heavily on Docker images. What is an agent to do?

I am using Colima as an alternative to Docker since it lets me declare a sandbox to limit any damage from an agent exploiting Docker. The attached .envrc file launches the appropriate colima directory when I enter my code directory (I could actually segment it even further to separate personal from work dockers).

The other risk I'm still working on is agents using colima to get around fence's network restrictions. Stay tuned.
