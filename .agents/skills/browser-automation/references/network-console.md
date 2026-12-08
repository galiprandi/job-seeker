# Network Inspection & Console

## Network inspection

```bash
node .agents/skills/browser-automation/scripts/browser.js exec network requests                    # list all network requests
node .agents/skills/browser-automation/scripts/browser.js exec network requests --filter "api"   # filter by URL pattern
node .agents/skills/browser-automation/scripts/browser.js exec network requests --clear          # clear the log
node .agents/skills/browser-automation/scripts/browser.js exec network har start                 # start HAR recording
node .agents/skills/browser-automation/scripts/browser.js exec network har stop .browser-profile/net.har     # stop and save HAR inside the credential perimeter
```

Useful for:
- Capturing API calls sites make internally
- Inspecting which headers/body fields an endpoint requires
- Debugging failed requests

HAR files can contain cookies, authorization headers, CSRF values, tokens, and personal data. Treat them as secrets: use the minimum necessary capture, never commit or share them, and delete them after debugging.

## Console

```bash
node .agents/skills/browser-automation/scripts/browser.js exec console          # console messages
node .agents/skills/browser-automation/scripts/browser.js exec console --clear  # clear console buffer
node .agents/skills/browser-automation/scripts/browser.js exec errors           # page errors only
node .agents/skills/browser-automation/scripts/browser.js exec errors --clear   # clear error buffer
```
